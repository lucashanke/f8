import { flushSync } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { slidePhotos } from './layout/layout';
import type { Photo, Placement, Slide, SlideLayout } from './layout/types';
import { EASE_IN_OUT, EASE_OUT, MS, prefersReducedMotion } from './motion';
import { pickPreview, type PreviewSet } from './render/preview';

/*
 * Pair, unpair and swap move photos between slides, or around one. Every slide
 * is a single canvas, so a copy of each photo that moved flies from where it was
 * drawn to where it is drawn now, while the canvases it leaves and lands on show
 * only their paper:
 *
 *   swap                         unpair (preview)
 *   ┌──────┐   ┌──────┐          ┌──────┐┊         ┌──────┐┊┌──────┐
 *   │  A ↓ │   │  B   │          │  A   │┊         │      │┊│      │
 *   │  B ↑ │ → │  A   │          │  B  →│┊   →     │  A   │┊│  B   │
 *   └──────┘   └──────┘          └──────┘┊         └──────┘┊└──────┘
 *                                    the next slide ┘
 *
 * A copy is the whole photo, clipped to the part on show. Moving it is a
 * transform and changing its crop is a clip-path, so a pair's strip opens into
 * a full photo without stretching.
 */

/** Where a photo is drawn on screen. */
export interface Shot {
  /** The whole photo's box in viewport px, as if none of it were cropped. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** How much is cropped off each side, as a fraction of that side. */
  crop: { top: number; right: number; bottom: number; left: number };
}

type Box = Pick<DOMRect, 'left' | 'top' | 'width'>;

/** Where `placement` puts `photo` once its slide (`slideWidth` px wide) is drawn into `box`. */
export function shotOf(placement: Placement, photo: Pick<Photo, 'width' | 'height'>, box: Box, slideWidth: number): Shot {
  const { source, dest } = placement;
  const toScreen = box.width / slideWidth;
  const scale = (dest.width / source.width) * toScreen;
  return {
    x: box.left + dest.x * toScreen - source.x * scale,
    y: box.top + dest.y * toScreen - source.y * scale,
    width: photo.width * scale,
    height: photo.height * scale,
    crop: {
      top: source.y / photo.height,
      right: 1 - (source.x + source.width) / photo.width,
      bottom: 1 - (source.y + source.height) / photo.height,
      left: source.x / photo.width,
    },
  };
}

/** The transform and clip-path that draw a copy laid out at `base` as `shot`. */
export function pose(base: Shot, shot: Shot): { transform: string; clipPath: string } {
  const { top, right, bottom, left } = shot.crop;
  const pct = (f: number) => `${f * 100}%`;
  return {
    transform: `translate(${shot.x - base.x}px, ${shot.y - base.y}px) scale(${shot.width / base.width})`,
    clipPath: `inset(${pct(top)} ${pct(right)} ${pct(bottom)} ${pct(left)})`,
  };
}

/** Under half a pixel and a hair of crop apart: not worth a flight. */
export function sameShot(a: Shot, b: Shot): boolean {
  const near = (p: number, q: number, by: number) => Math.abs(p - q) < by;
  return (
    near(a.x, b.x, 0.5) &&
    near(a.y, b.y, 0.5) &&
    near(a.width, b.width, 0.5) &&
    (['top', 'right', 'bottom', 'left'] as const).every((side) => near(a.crop[side], b.crop[side], 1e-3))
  );
}

/** A photo seen on screen: the canvas it's drawn on, and where. */
export interface Sighting<C = HTMLCanvasElement> {
  canvas: C;
  shot: Shot;
}

export interface Move<C = HTMLCanvasElement> {
  photoId: string;
  from: Sighting<C>;
  to: Sighting<C>;
}

/** The photos on screen both before and after a change, and drawn somewhere else after it. */
export function movesBetween<C>(before: ReadonlyMap<string, Sighting<C>>, after: ReadonlyMap<string, Sighting<C>>): Move<C>[] {
  return [...after].flatMap(([photoId, to]) => {
    const from = before.get(photoId);
    return from && !sameShot(from.shot, to.shot) ? [{ photoId, from, to }] : [];
  });
}

/** What flyPhotos needs to know about the carousel: the store fits. */
export interface PhotoLibrary {
  readonly slides: readonly Slide[];
  previewsOf(photoId: string): PreviewSet;
}

/** Every slide canvas on the page, with the layout it draws. */
const canvases = new Map<HTMLCanvasElement, () => SlideLayout>();

/** Put on a slide's canvas, so its photos can fly in and out of it. */
export function slideCanvas(layout: () => SlideLayout): Attachment<HTMLCanvasElement> {
  return (canvas) => {
    canvases.set(canvas, layout);
    return () => {
      canvases.delete(canvas);
      hidden.delete(canvas);
    };
  };
}

function sightings(slides: readonly Slide[]): Map<string, Sighting> {
  const photos = new Map(slides.flatMap(slidePhotos).map((p) => [p.id, p]));
  const seen = new Map<string, Sighting>();
  for (const [canvas, layoutOf] of canvases) {
    const box = canvas.getBoundingClientRect();
    if (!box.width) continue;
    const layout = layoutOf();
    for (const placement of layout.placements) {
      const photo = photos.get(placement.photoId);
      if (photo) seen.set(photo.id, { canvas, shot: shotOf(placement, photo, box, layout.width) });
    }
  }
  return seen;
}

/** Photos on screen while flyPhotos makes its change: they arrive by air. */
let airborne: ReadonlySet<string> = new Set();

/** For a list row coming in during flyPhotos: its photo flies in, so the row only fades. */
export function arrivesByAir(slide: Slide): boolean {
  return slidePhotos(slide).some((p) => airborne.has(p.id));
}

/**
 * Make `change` (pair, unpair or swap) and fly every photo it moved to its new
 * place. Reduced motion skips the flight: each old photo fades where it was.
 */
export function flyPhotos(library: PhotoLibrary, change: () => void): void {
  const before = sightings(library.slides);
  airborne = new Set(before.keys());
  try {
    change();
    flushSync();
  } finally {
    airborne = new Set();
  }
  const moves = movesBetween(before, sightings(library.slides));
  if (!moves.length) return;
  const root = rootFor(moves.map((m) => m.to.canvas));
  const reduced = prefersReducedMotion();
  for (const move of moves) {
    const photo = library.slides.flatMap(slidePhotos).find((p) => p.id === move.photoId)!;
    (reduced ? fade : fly)(move, photo, library.previewsOf(photo.id), root);
  }
  reveal();
}

interface Flight {
  copy: HTMLCanvasElement;
  /** Where the copy is laid out; its transform takes it from here. */
  base: Shot;
  animation: Animation;
  /** Left and landed on: they show only paper until it's down. */
  canvases: HTMLCanvasElement[];
}

const flights = new Map<string, Flight>();
const hidden = new Set<HTMLCanvasElement>();

function fly(move: Move, photo: Photo, previews: PreviewSet, root: HTMLElement): void {
  const { from, to } = move;
  const caught = flights.get(photo.id);
  let copy: HTMLCanvasElement;
  let base: Shot;
  let keyframes: Keyframe[];
  if (caught?.copy.isConnected) {
    // Caught mid-air (a second swap): carry on from wherever it is now.
    caught.animation.commitStyles();
    caught.animation.cancel();
    ({ copy, base } = caught);
    keyframes = [pose(base, to.shot)];
  } else {
    land(photo.id);
    const made = copyOf(photo, previews, Math.max(from.shot.width, to.shot.width));
    if (!made) return;
    copy = made;
    base = from.shot;
    place(copy, base, root, to.canvas);
    keyframes = [pose(base, base), pose(base, to.shot)];
  }
  const animation = copy.animate(keyframes, { duration: MS.flight, easing: EASE_IN_OUT, fill: 'forwards' });
  flights.set(photo.id, { copy, base, animation, canvases: [from.canvas, to.canvas] });
  for (const canvas of [from.canvas, to.canvas]) {
    canvas.style.visibility = 'hidden';
    hidden.add(canvas);
  }
  animation.onfinish = () => land(photo.id);
}

/** Reduced motion: the old photo stays where it was and fades over the new one. */
function fade({ from, to }: Move, photo: Photo, previews: PreviewSet, root: HTMLElement): void {
  land(photo.id);
  const copy = copyOf(photo, previews, from.shot.width);
  if (!copy) return;
  place(copy, from.shot, root, to.canvas);
  copy.style.clipPath = pose(from.shot, from.shot).clipPath;
  const animation = copy.animate({ opacity: [1, 0] }, { duration: MS.rowExit, easing: EASE_OUT, fill: 'forwards' });
  flights.set(photo.id, { copy, base: from.shot, animation, canvases: [] });
  animation.onfinish = () => land(photo.id);
}

function land(photoId: string): void {
  const flight = flights.get(photoId);
  if (!flight) return;
  flight.animation.cancel();
  flight.copy.remove();
  flights.delete(photoId);
  reveal();
}

/** Show the canvases no flight is leaving or landing on any more. */
function reveal(): void {
  const busy = new Set([...flights.values()].flatMap((f) => f.canvases));
  for (const canvas of hidden) {
    if (busy.has(canvas)) continue;
    canvas.style.visibility = '';
    hidden.delete(canvas);
  }
}

/** The whole photo, sharp enough for the larger of its two sizes. */
function copyOf(photo: Photo, previews: PreviewSet, cssWidth: number): HTMLCanvasElement | null {
  const needed = (cssWidth * devicePixelRatio) / photo.width;
  const preview = pickPreview(previews, needed);
  const ctx = document.createElement('canvas').getContext('2d');
  if (!preview || !ctx) return null;
  const scale = Math.min(needed, preview.scale);
  ctx.canvas.width = Math.max(1, Math.round(photo.width * scale));
  ctx.canvas.height = Math.max(1, Math.round(photo.height * scale));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(preview.image, 0, 0, photo.width * preview.scale, photo.height * preview.scale, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.canvas.className = 'flight';
  return ctx.canvas;
}

/**
 * Copies fly inside the slide they land on (marked data-flight-root), just above
 * its canvas, so the slide's own buttons stay on top. Off a slide (the list) they
 * fly over the page.
 */
function rootFor(landings: HTMLCanvasElement[]): HTMLElement {
  const inView = landings.find((canvas) => {
    const box = canvas.getBoundingClientRect();
    return box.right > 0 && box.left < innerWidth && box.bottom > 0 && box.top < innerHeight;
  });
  return inView?.closest<HTMLElement>('[data-flight-root]') ?? layer();
}

function place(copy: HTMLCanvasElement, shot: Shot, root: HTMLElement, landing: HTMLCanvasElement): void {
  const origin = root.getBoundingClientRect();
  copy.style.left = `${shot.x - origin.left - root.clientLeft}px`;
  copy.style.top = `${shot.y - origin.top - root.clientTop}px`;
  copy.style.width = `${shot.width}px`;
  copy.style.height = `${shot.height}px`;
  const host = [...root.children].find((child) => child.contains(landing));
  if (host) host.after(copy);
  else root.append(copy);
}

let pageLayer: HTMLElement | undefined;

function layer(): HTMLElement {
  if (!pageLayer?.isConnected) {
    pageLayer = document.createElement('div');
    pageLayer.className = 'flight-layer';
    document.body.append(pageLayer);
  }
  return pageLayer;
}
