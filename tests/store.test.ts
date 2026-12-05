import { describe, expect, it, vi } from 'vitest';
import type { Decoder } from '../src/lib/decode';
import { makePhoto } from '../src/lib/layout/layout';
import { DEFAULT_SETTINGS, SETTINGS_KEY } from '../src/lib/settings';
import { Store, type KeyValueStorage } from '../src/lib/store.svelte';

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

/** Files are named "<label>_<width>x<height>.jpg"; "bad" in the name fails to decode. */
const fakeDecode: Decoder = async (file, id) => {
  if (file.name.includes('bad')) throw new Error('unreadable');
  const [, w, h] = /_(\d+)x(\d+)\./.exec(file.name)!;
  return {
    photo: makePhoto(id, Number(w), Number(h)),
    previews: [{ image: {} as HTMLImageElement, scale: 0.1, release: vi.fn() }],
  };
};

const file = (name: string, type = 'image/jpeg') => new File(['x'], name, { type });
const L = (label: string) => file(`${label}_6000x4000.jpg`);
const P = (label: string) => file(`${label}_4000x6000.jpg`);

async function storeWith(...files: File[]) {
  const store = new Store(memoryStorage(), fakeDecode);
  await store.addFiles(files);
  return store;
}

const names = (store: Store) =>
  store.slides.map((s) => (s.kind === 'single' ? [s.photo] : s.photos).map((p) => store.nameOf(p.id).replace(/_\d+x\d+$/, '')).join('+'));

describe('settings', () => {
  it('loads saved settings and falls back to defaults', () => {
    const saved = { ratio: '4:5', border: 20, color: '#000000', sharpen: 'low' };
    expect(new Store(memoryStorage({ [SETTINGS_KEY]: JSON.stringify(saved) })).settings).toEqual(saved);
    expect(new Store(memoryStorage()).settings).toEqual(DEFAULT_SETTINGS);
  });

  it('saves every change, and the frame follows ratio and border', () => {
    const storage = memoryStorage();
    const store = new Store(storage);
    store.setSettings({ ratio: '4:5', border: 10 });
    expect(JSON.parse(storage.data[SETTINGS_KEY]!)).toEqual({ ...DEFAULT_SETTINGS, ratio: '4:5', border: 10 });
    expect(store.frame).toMatchObject({ width: 1080, height: 1350, border: 10 });
  });

  it('starts from defaults and keeps changes in memory when storage throws', () => {
    const broken: KeyValueStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const store = new Store(broken);
    expect(store.settings).toEqual(DEFAULT_SETTINGS);
    expect(() => store.setSettings({ ratio: '4:5' })).not.toThrow();
    expect(store.settings.ratio).toBe('4:5');
  });

  it('ignores outdated or corrupt saved settings field by field', () => {
    const storage = memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ ratio: '1:1', border: 15, extra: true }) });
    expect(new Store(storage).settings).toEqual({ ...DEFAULT_SETTINGS, border: 15 });
    expect(new Store(memoryStorage({ [SETTINGS_KEY]: '{not json' })).settings).toEqual(DEFAULT_SETTINGS);
  });
});

describe('adding photos', () => {
  it('adds each image as a single slide, in order, with its file name', async () => {
    const store = await storeWith(L('kiosk'), P('tram'));
    expect(names(store)).toEqual(['kiosk', 'tram']);
    expect(store.adding).toBeNull();
  });

  it('skips non-images and reports the ones it could not read', async () => {
    const store = await storeWith(file('notes.txt', 'text/plain'), L('a'), file('bad_1x1.jpg'), file('IMG.HEIC', ''));
    expect(names(store)).toEqual(['a']);
    expect(store.notice).toBe("Couldn't open bad_1x1.jpg and IMG.HEIC. Try a JPEG, PNG or WebP.");
  });

  it('decodes one file at a time, reporting progress', async () => {
    const seen: string[] = [];
    const store: Store = new Store(memoryStorage(), async (f, id) => {
      seen.push(`${store.adding?.done}/${store.adding?.total} slides=${store.slides.length}`);
      return fakeDecode(f, id);
    });
    await store.addFiles([L('a'), L('b')]);
    expect(seen).toEqual(['0/2 slides=0', '1/2 slides=1']);
    expect(store.adding).toBeNull();
  });
});

describe('selection and pairing', () => {
  it('toggles selection in tap order and maps it to slide positions', async () => {
    const store = await storeWith(L('a'), L('b'), L('c'));
    const [a, , c] = store.slides;
    store.toggleSelected(c!.id);
    store.toggleSelected(a!.id);
    expect(store.selectedIndices).toEqual([2, 0]);
    store.toggleSelected(c!.id);
    expect(store.selectedIndices).toEqual([0]);
    store.clearSelection();
    expect(store.selection).toEqual([]);
  });

  it('pairs the two selected landscapes and clears the selection', async () => {
    const store = await storeWith(L('a'), P('p'), L('b'));
    store.toggleSelected(store.slides[2]!.id);
    store.toggleSelected(store.slides[0]!.id);
    store.pairSelected();
    expect(names(store)).toEqual(['a+b', 'p']);
    expect(store.selection).toEqual([]);
    expect(store.notice).toBeNull();
  });

  it('refuses a mixed pair with an explanation and keeps the selection', async () => {
    const store = await storeWith(L('a'), P('p'));
    store.slides.forEach((s) => store.toggleSelected(s.id));
    store.pairSelected();
    expect(names(store)).toEqual(['a', 'p']);
    expect(store.notice).toMatch(/can't share a slide/);
    expect(store.selection).toHaveLength(2);
  });

  it('keeps a pair selected through a swap, and unpair clears it', async () => {
    const store = await storeWith(L('a'), L('b'));
    store.slides.forEach((s) => store.toggleSelected(s.id));
    store.pairSelected();
    store.toggleSelected(store.slides[0]!.id);
    store.swap(0);
    expect(names(store)).toEqual(['b+a']);
    expect(store.selectedIndices).toEqual([0]);
    store.unpair(0);
    expect(names(store)).toEqual(['b', 'a']);
    expect(store.selection).toEqual([]);
  });

  it('pairs a slide dropped on another in the target\'s place, and clears the selection', async () => {
    const store = await storeWith(L('a'), P('p'), L('b'), P('q'));
    store.toggleSelected(store.slides[1]!.id);
    store.pairOnto(store.slides[0]!.id, store.slides[2]!.id);
    expect(names(store)).toEqual(['p', 'a+b', 'q']);
    expect(store.selection).toEqual([]);
    expect(store.notice).toBeNull();
  });

  it('refuses dropping a landscape on a portrait with the same explanation as the Pair button', async () => {
    const store = await storeWith(L('a'), P('p'));
    store.pairOnto(store.slides[0]!.id, store.slides[1]!.id);
    expect(names(store)).toEqual(['a', 'p']);
    expect(store.notice).toMatch(/can't share a slide/);
  });

  it('says which slides can be paired, by id', async () => {
    const store = await storeWith(L('a'), P('p'), L('b'));
    const [a, p, b] = store.slides.map((s) => s.id);
    expect(store.canPair(a!, b!)).toBe(true);
    expect(store.canPair(b!, a!)).toBe(true);
    expect(store.canPair(a!, p!)).toBe(false);
    expect(store.canPair(a!, a!)).toBe(false);
    expect(store.canPair(a!, 'gone')).toBe(false);
  });

  it('ignores selected ids whose slides are gone', async () => {
    const store = await storeWith(L('a'));
    store.toggleSelected('gone');
    expect(store.selectedIndices).toEqual([]);
  });
});

describe('remove', () => {
  it('drops the slides, releases their previews and forgets their names', async () => {
    const store = await storeWith(L('a'), L('b'), L('c'));
    const [a, b] = store.slides;
    const photoId = a!.kind === 'single' ? a!.photo.id : '';
    const preview = store.previewsOf(photoId)[0]!;
    store.remove([a!.id, b!.id]);
    expect(names(store)).toEqual(['c']);
    expect(store.removed?.text).toBe('2 slides removed');
    // Kept until the removal can no longer be undone.
    expect(preview.release).not.toHaveBeenCalled();
    store.commitRemove();
    expect(store.removed).toBeNull();
    expect(preview.release).toHaveBeenCalled();
    expect(store.previewsOf(photoId)).toEqual([]);
    expect(store.nameOf(photoId)).toBe('Photo');
  });

  it('undoes a removal, putting each slide back in its place', async () => {
    const store = await storeWith(L('a'), L('b'), L('c'), L('d'));
    const [a, , c] = store.slides;
    const photoId = a!.kind === 'single' ? a!.photo.id : '';
    const preview = store.previewsOf(photoId)[0]!;
    store.remove([a!.id, c!.id]);
    expect(names(store)).toEqual(['b', 'd']);
    store.undoRemove();
    expect(names(store)).toEqual(['a', 'b', 'c', 'd']);
    expect(store.removed).toBeNull();
    expect(preview.release).not.toHaveBeenCalled();
    expect(store.nameOf(photoId)).toMatch(/^a_/);
  });

  it('makes the previous removal final when another one starts', async () => {
    const store = await storeWith(L('a'), L('b'), L('c'));
    const [a, b] = store.slides;
    const preview = store.previewsOf(a!.kind === 'single' ? a!.photo.id : '')[0]!;
    store.remove([a!.id]);
    store.remove([b!.id]);
    expect(preview.release).toHaveBeenCalled();
    expect(store.removed?.text).toBe('Slide removed');
    store.undoRemove();
    expect(names(store)).toEqual(['b', 'c']);
  });

  it('keeps the preview position inside the carousel', async () => {
    const store = await storeWith(L('a'), L('b'), L('c'));
    store.openPreview(2);
    store.remove([store.slides[2]!.id]);
    expect(store.current).toBe(1);
    store.remove(store.slides.map((s) => s.id));
    expect(store.current).toBe(0);
  });
});

describe('layouts', () => {
  it('reuses layouts of untouched slides and recomputes the changed one', async () => {
    const store = await storeWith(P('a'), P('b'));
    const before = store.layouts;
    const b = store.slides[1]!;
    store.setAnchor(b.kind === 'single' ? b.photo.id : '', 'top');
    expect(store.layouts[0]).toBe(before[0]);
    expect(store.layouts[1]).not.toBe(before[1]);
    expect(store.layouts[1]!.placements[0]!.source.y).toBe(0);
  });

  it('keeps layouts through a reorder', async () => {
    const store = await storeWith(P('a'), P('b'));
    const [la, lb] = store.layouts;
    store.move(0, 1);
    expect(store.layouts).toEqual([lb, la]);
    expect(store.layouts[0]).toBe(lb);
  });

  it('recomputes every layout when the border changes, but not for the colour', async () => {
    const store = await storeWith(P('a'));
    const before = store.layouts[0];
    store.setSettings({ color: '#000000' });
    expect(store.layouts[0]).toBe(before);
    store.setSettings({ border: 0 });
    expect(store.layouts[0]).not.toBe(before);
    expect(store.layouts[0]!.placements[0]!.dest).toMatchObject({ x: 0, y: 0, width: 1080, height: 1440 });
  });
});

describe('navigation', () => {
  it('opening the preview goes to that slide and clears the selection', async () => {
    const store = await storeWith(L('a'), L('b'));
    store.toggleSelected(store.slides[0]!.id);
    store.openPreview(1);
    expect(store.view).toBe('preview');
    expect(store.current).toBe(1);
    expect(store.selection).toEqual([]);
  });
});

describe('exportRequest', () => {
  it('builds one job per slide in carousel order, with the original files and current layouts', async () => {
    const files = [L('a'), L('b'), P('c')];
    const store = await storeWith(...files);
    store.toggleSelected(store.slides[0]!.id);
    store.toggleSelected(store.slides[1]!.id);
    store.pairSelected();
    store.move(1, 0);
    store.setSettings({ color: '#000000', sharpen: 'high' });

    const { jobs, options } = store.exportRequest();
    expect(jobs.map((j) => j.name)).toEqual(['c_4000x6000', 'a_6000x4000']);
    expect(jobs.map((j) => j.layout)).toEqual(store.layouts);
    const [c, ab] = jobs;
    expect(Object.values(c!.photos)).toEqual([{ file: files[2], width: 4000, height: 6000 }]);
    expect(Object.values(ab!.photos).map((p) => p.file)).toEqual([files[0], files[1]]);
    expect(Object.keys(ab!.photos)).toEqual(ab!.layout.placements.map((p) => p.photoId));
    expect(options).toEqual({ color: '#000000', sharpen: { radius: 1, amount: 0.95, threshold: 2 } });
  });

  it('uses the anchor-adjusted layout and no sharpening when set to none', async () => {
    const store = await storeWith(P('a'));
    store.setAnchor((store.slides[0] as { photo: { id: string } }).photo.id, 'top');
    store.setSettings({ sharpen: 'none' });
    const { jobs, options } = store.exportRequest();
    expect(jobs[0]!.layout.placements[0]!.source.y).toBe(0);
    expect(options.sharpen).toBeNull();
  });

  it('is a snapshot that structured clone can carry to a worker', async () => {
    const store = await storeWith(L('a'));
    const request = store.exportRequest();
    expect(() => structuredClone(request)).not.toThrow();
    store.setSettings({ color: '#ffffff' });
    expect(request.options.color).toBe(DEFAULT_SETTINGS.color);
  });

  it('is empty for an empty carousel', () => {
    expect(new Store(memoryStorage(), fakeDecode).exportRequest().jobs).toEqual([]);
  });
});
