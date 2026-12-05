import { pairKind } from './layout/layout';
import type { Anchor, Photo, Slide } from './layout/types';

/** Instagram's carousel limit. */
export const MAX_SLIDES = 20;

/** A slide in the carousel. The id survives reordering, swapping and anchor changes. */
export type CarouselSlide = Slide & { id: string };

export type PairError = 'mixed' | 'not-singles';

export const single = (photo: Photo, id: string = crypto.randomUUID()): CarouselSlide => ({ id, kind: 'single', photo });

export function addPhotos(slides: readonly CarouselSlide[], photos: readonly Photo[]): CarouselSlide[] {
  return [...slides, ...photos.map((photo) => single(photo))];
}

export function move(slides: readonly CarouselSlide[], from: number, to: number): CarouselSlide[] {
  const next = [...slides];
  const [slide] = next.splice(from, 1);
  if (!slide) return next;
  next.splice(Math.max(0, Math.min(to, next.length)), 0, slide);
  return next;
}

export type PairResult = { ok: true; slides: CarouselSlide[] } | { ok: false; reason: PairError };

/** Why slides i and j can't be paired, or null if they can. */
export function pairError(slides: readonly CarouselSlide[], i: number, j: number): PairError | null {
  const a = slides[i];
  const b = slides[j];
  if (i === j || a?.kind !== 'single' || b?.kind !== 'single') return 'not-singles';
  if (pairKind(a.photo, b.photo) === 'mixed') return 'mixed';
  return null;
}

/** Merge two single slides into a pair at the earlier position; the earlier photo goes first. */
export function pair(slides: readonly CarouselSlide[], i: number, j: number): PairResult {
  const reason = pairError(slides, i, j);
  if (reason) return { ok: false, reason };
  const [first, second] = i < j ? [i, j] : [j, i];
  const a = slides[first] as Slide & { kind: 'single' };
  const b = slides[second] as Slide & { kind: 'single' };
  const next = slides.filter((_, k) => k !== second);
  next[first] = { id: crypto.randomUUID(), kind: 'pair', photos: [a.photo, b.photo] };
  return { ok: true, slides: next };
}

/**
 * What dropping slide `from` on slide `onto` does: pair them where `onto` is.
 * The photos keep their carousel order, as with pair().
 */
export function pairOnto(slides: readonly CarouselSlide[], from: number, onto: number): PairResult {
  const result = pair(slides, from, onto);
  if (!result.ok || from > onto) return result;
  // pair() put it at `from`; everything between moved up one, so `onto`'s place is now onto - 1.
  return { ok: true, slides: move(result.slides, from, onto - 1) };
}

/** Split a pair back into two singles in its place. */
export function unpair(slides: readonly CarouselSlide[], i: number): CarouselSlide[] {
  const slide = slides[i];
  if (slide?.kind !== 'pair') return [...slides];
  return [...slides.slice(0, i), ...slide.photos.map((photo) => single(photo)), ...slides.slice(i + 1)];
}

/** Swap the order of the photos within a pair; it stays the same slide. */
export function swap(slides: readonly CarouselSlide[], i: number): CarouselSlide[] {
  const slide = slides[i];
  if (slide?.kind !== 'pair') return [...slides];
  const next = [...slides];
  next[i] = { ...slide, photos: [slide.photos[1], slide.photos[0]] };
  return next;
}

export function remove(slides: readonly CarouselSlide[], ids: ReadonlySet<string>): CarouselSlide[] {
  return slides.filter((s) => !ids.has(s.id));
}

/** Change one photo's anchor. Slides without that photo are returned as the same objects. */
export function setAnchor(slides: readonly CarouselSlide[], photoId: string, anchor: Anchor): CarouselSlide[] {
  const update = (p: Photo) => (p.id === photoId ? { ...p, anchor } : p);
  return slides.map((s) => {
    if (s.kind === 'single') return s.photo.id === photoId ? { ...s, photo: update(s.photo) } : s;
    return s.photos.some((p) => p.id === photoId) ? { ...s, photos: [update(s.photos[0]), update(s.photos[1])] } : s;
  });
}
