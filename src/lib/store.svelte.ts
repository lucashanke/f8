import * as carousel from './carousel';
import type { CarouselSlide } from './carousel';
import { baseName, decodePhoto, type StoredPreview, type Decoder } from './decode';
import { pairErrorText, unreadableText } from './describe';
import type { ExportJob } from './export/pipeline';
import type { ExportRequest } from './export/protocol';
import { makeFrame } from './layout/frame';
import { layoutSlide, slidePhotos } from './layout/layout';
import type { Anchor, Slide, SlideLayout } from './layout/types';
import { DEFAULT_SETTINGS, SETTINGS_KEY, SHARPEN, parseSettings, type Settings } from './settings';

export type View = 'slides' | 'preview';

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

interface PhotoAsset {
  name: string;
  /** The original, read again at full resolution on export. */
  file: File;
  previews: StoredPreview[];
}

const NO_PREVIEWS: StoredPreview[] = [];

export class Store {
  settings = $state<Settings>({ ...DEFAULT_SETTINGS });
  slides = $state.raw<CarouselSlide[]>([]);
  /** Photos just picked whose thumbnail hasn't been shown yet, so it can develop in once. Not reactive. */
  readonly fresh = new Set<string>();
  /** Selected slide ids, in tap order. */
  selection = $state.raw<string[]>([]);
  view = $state<View>('slides');
  /** Slide index the preview pager shows. */
  current = $state(0);
  adding = $state<{ done: number; total: number } | null>(null);
  notice = $state<string | null>(null);
  /**
   * The latest removal, undoable while its toast shows. Its photos' files and
   * previews are kept until then: commitRemove lets them go.
   */
  removed = $state.raw<{ text: string; slides: { index: number; slide: CarouselSlide }[] } | null>(null);

  frame = $derived(makeFrame({ ratio: this.settings.ratio, border: this.settings.border }));
  indexById = $derived(new Map(this.slides.map((s, i) => [s.id, i])));
  selectedIndices = $derived(
    this.selection.map((id) => this.indexById.get(id)).filter((i): i is number => i !== undefined),
  );

  /**
   * One layout per slide, reused while the slide object and frame are unchanged,
   * so an anchor tap or a reorder only redraws the slides it touched.
   */
  layouts = $derived.by(() => {
    const frame = this.frame;
    const frameKey = `${frame.width}x${frame.height}/${frame.border}/${frame.maxCrop}`;
    if (frameKey !== this.#layoutFrameKey) {
      this.#layoutCache = new WeakMap();
      this.#layoutFrameKey = frameKey;
    }
    return this.slides.map((slide) => {
      let layout = this.#layoutCache.get(slide);
      if (!layout) {
        layout = layoutSlide(slide, frame);
        this.#layoutCache.set(slide, layout);
      }
      return layout;
    });
  });

  /** Assets are added before the slides that use them, so this needn't be reactive. */
  #assets = new Map<string, PhotoAsset>();
  #layoutCache = new WeakMap<Slide, SlideLayout>();
  #layoutFrameKey = '';
  #storage: KeyValueStorage;
  #decode: Decoder;

  constructor(storage: KeyValueStorage, decode: Decoder = decodePhoto) {
    this.#storage = storage;
    this.#decode = decode;
    let stored: string | null = null;
    try {
      stored = storage.getItem(SETTINGS_KEY);
    } catch {
      // storage blocked: start from defaults
    }
    this.settings = parseSettings(stored);
  }

  setSettings(patch: Partial<Settings>): void {
    Object.assign(this.settings, patch);
    try {
      this.#storage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // storage full or blocked: keep the change for this session only
    }
  }

  previewsOf = (photoId: string): StoredPreview[] => this.#assets.get(photoId)?.previews ?? NO_PREVIEWS;
  nameOf = (photoId: string): string => this.#assets.get(photoId)?.name ?? 'Photo';

  async addFiles(files: Iterable<File>): Promise<void> {
    const images = [...files].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    if (!images.length) return;
    const failed: string[] = [];
    this.adding = { done: 0, total: images.length };
    // One at a time: a full-size camera file decodes to ~150 MB of pixels.
    for (const [done, file] of images.entries()) {
      try {
        const { photo, previews } = await this.#decode(file, crypto.randomUUID());
        this.#assets.set(photo.id, { name: baseName(file.name), file, previews });
        this.fresh.add(photo.id);
        this.slides = carousel.addPhotos(this.slides, [photo]);
      } catch {
        failed.push(file.name);
      }
      this.adding = { done: done + 1, total: images.length };
    }
    this.adding = null;
    if (failed.length) this.notice = unreadableText(failed);
  }

  toggleSelected(id: string): void {
    this.selection = this.selection.includes(id) ? this.selection.filter((s) => s !== id) : [...this.selection, id];
  }

  clearSelection(): void {
    this.selection = [];
  }

  move(from: number, to: number): void {
    this.slides = carousel.move(this.slides, from, to);
  }

  pairSelected(): void {
    const [a = -1, b = -1] = this.selectedIndices;
    this.#applyPair(carousel.pair(this.slides, a, b));
  }

  #indexOf(id: string): number {
    return this.slides.findIndex((s) => s.id === id);
  }

  /** Whether the slides with these ids can be paired (for highlighting a drop target). */
  canPair(id: string, otherId: string): boolean {
    return carousel.pairError(this.slides, this.#indexOf(id), this.#indexOf(otherId)) === null;
  }

  /** Drop the slide `id` on the slide `ontoId`: pair them in the target's place. */
  pairOnto(id: string, ontoId: string): void {
    this.#applyPair(carousel.pairOnto(this.slides, this.#indexOf(id), this.#indexOf(ontoId)));
  }

  #applyPair(result: carousel.PairResult): void {
    if (!result.ok) {
      this.notice = pairErrorText(result.reason);
      return;
    }
    this.slides = result.slides;
    this.selection = [];
  }

  unpair(index: number): void {
    this.slides = carousel.unpair(this.slides, index);
    this.selection = [];
  }

  swap(index: number): void {
    this.slides = carousel.swap(this.slides, index);
  }

  remove(ids: Iterable<string>): void {
    const doomed = new Set(ids);
    const slides = this.slides.flatMap((slide, index) => (doomed.has(slide.id) ? [{ index, slide }] : []));
    if (!slides.length) return;
    this.commitRemove();
    this.removed = { text: slides.length === 1 ? 'Slide removed' : `${slides.length} slides removed`, slides };
    this.slides = carousel.remove(this.slides, doomed);
    this.selection = [];
    this.current = Math.min(this.current, Math.max(0, this.slides.length - 1));
  }

  /** Put the removed slides back where they stood (or at the end, if the carousel has since shrunk). */
  undoRemove(): void {
    if (!this.removed) return;
    const slides = [...this.slides];
    for (const { index, slide } of this.removed.slides) slides.splice(Math.min(index, slides.length), 0, slide);
    this.slides = slides;
    this.removed = null;
  }

  /** Make the latest removal final: release its photos' previews and files. */
  commitRemove(): void {
    for (const photo of this.removed?.slides.flatMap(({ slide }) => slidePhotos(slide)) ?? []) {
      for (const preview of this.previewsOf(photo.id)) preview.release();
      this.#assets.delete(photo.id);
      this.fresh.delete(photo.id);
    }
    this.removed = null;
  }

  setAnchor(photoId: string, anchor: Anchor): void {
    this.slides = carousel.setAnchor(this.slides, photoId, anchor);
  }

  /** What the export worker needs, snapshotted: later edits don't change a running export. */
  exportRequest(): ExportRequest {
    const jobs = this.slides.map((slide, i): ExportJob => {
      const photos = slidePhotos(slide);
      return {
        name: this.nameOf(photos[0]!.id),
        layout: this.layouts[i]!,
        photos: Object.fromEntries(
          photos.map((p) => {
            const asset = this.#assets.get(p.id);
            if (!asset) throw new Error(`No file for photo ${p.id}`);
            return [p.id, { file: asset.file, width: p.width, height: p.height }];
          }),
        ),
      };
    });
    return { jobs, options: { color: this.settings.color, sharpen: SHARPEN[this.settings.sharpen] } };
  }

  openPreview(index: number): void {
    this.current = index;
    this.view = 'preview';
    this.selection = [];
  }
}
