import type { Frame } from './frame';
import { cropToRatio, fitCentered, fitIn, floorDiv, pyRound } from './math';
import type { Anchor, LayoutWarning, Photo, Placement, Rect, Slide, SlideLayout } from './types';

export type PairKind = 'stacked' | 'side-by-side' | 'mixed';

/** The one place photos are created: sizes must be positive whole pixels. */
export function makePhoto(id: string, width: number, height: number, anchor: Anchor = 'center'): Photo {
  const ok = (n: number) => Number.isInteger(n) && n > 0;
  if (!ok(width) || !ok(height)) throw new RangeError(`Photo ${id} has invalid size ${width}x${height}`);
  return { id, width, height, anchor };
}

export function isLandscape(photo: Photo): boolean {
  return photo.width > photo.height;
}

/** Two landscapes stack, two portraits sit side by side, a mix can't share a frame. */
export function pairKind(a: Photo, b: Photo): PairKind {
  const la = isLandscape(a);
  if (la !== isLandscape(b)) return 'mixed';
  return la ? 'stacked' : 'side-by-side';
}

export function slidePhotos(slide: Slide): readonly Photo[] {
  return slide.kind === 'single' ? [slide.photo] : slide.photos;
}

export function wholePhoto(photo: Photo): Rect {
  return { x: 0, y: 0, width: photo.width, height: photo.height };
}

export function layoutSlide(slide: Slide, frame: Frame): SlideLayout {
  const warnings: LayoutWarning[] = [];
  const { placements, trimmed } =
    slide.kind === 'single' ? single(frame, slide.photo, warnings) : pair(frame, slide.photos, warnings);
  return { width: frame.width, height: frame.height, placements, warnings, trimmed };
}

interface Arranged {
  placements: Placement[];
  trimmed: number;
}

function single(frame: Frame, photo: Photo, warnings: LayoutWarning[]): Arranged {
  if (isLandscape(photo)) {
    warnings.push({ kind: 'single-landscape', photoId: photo.id });
    const dest = fitCentered(photo.width, photo.height, frame.window);
    return { placements: [{ photoId: photo.id, source: wholePhoto(photo), dest }], trimmed: 0 };
  }
  const { placement, lost } = fillSlot(frame, photo, frame.window, warnings);
  return { placements: [placement], trimmed: lost };
}

function pair(frame: Frame, photos: readonly [Photo, Photo], warnings: LayoutWarning[]): Arranged {
  const kind = pairKind(...photos);
  if (kind === 'mixed') throw new Error('A landscape and a portrait cannot share a frame');
  return kind === 'stacked' ? stacked(frame, photos, warnings) : sideBySide(frame, photos, warnings);
}

/**
 *   ┌─────────────┐
 *   │ ┌─────────┐ │  top slot:    (window height - border) // 2
 *   │ └─────────┘ │  gap:         border
 *   │ ┌─────────┐ │  bottom slot: the rest (absorbs rounding)
 *   │ └─────────┘ │
 *   └─────────────┘
 */
function stacked(frame: Frame, [top, bottom]: readonly [Photo, Photo], warnings: LayoutWarning[]): Arranged {
  const { border, window } = frame;
  const topHeight = floorDiv(window.height - border, 2);
  const bottomHeight = window.height - border - topHeight;
  const a = fillSlot(frame, top, { ...window, height: topHeight }, warnings);
  const b = fillSlot(frame, bottom, { ...window, y: window.y + topHeight + border, height: bottomHeight }, warnings);
  return { placements: [a.placement, b.placement], trimmed: Math.max(a.lost, b.lost) };
}

/** Both photos at the same height, one border apart, centred with bands. */
function sideBySide(frame: Frame, [left, right]: readonly [Photo, Photo], warnings: LayoutWarning[]): Arranged {
  const { border, window } = frame;
  const slotWidth = floorDiv(window.width - border, 2);
  const fitHeight = (p: Photo) => fitIn(p.width, p.height, slotWidth, window.height)[1];
  const height = Math.min(fitHeight(left), fitHeight(right));
  const leftWidth = pyRound((left.width * height) / left.height);
  const rightWidth = pyRound((right.width * height) / right.height);
  const x = floorDiv(frame.width - (leftWidth + border + rightWidth), 2);
  const y = floorDiv(frame.height - height, 2);
  warnings.push({ kind: 'side-by-side', photoIds: [left.id, right.id] });
  return {
    placements: [
      { photoId: left.id, source: wholePhoto(left), dest: { x, y, width: leftWidth, height } },
      { photoId: right.id, source: wholePhoto(right), dest: { x: x + leftWidth + border, y, width: rightWidth, height } },
    ],
    trimmed: 0,
  };
}

/**
 * Crop the photo to fill the slot exactly. If that would remove more than
 * maxCrop, fit the whole photo centred in the slot with bands instead.
 */
function fillSlot(
  frame: Frame,
  photo: Photo,
  slot: Rect,
  warnings: LayoutWarning[],
): { placement: Placement; lost: number } {
  const { rect, lost } = cropToRatio(photo.width, photo.height, slot.width / slot.height, photo.anchor);
  if (lost <= frame.maxCrop) return { placement: { photoId: photo.id, source: rect, dest: { ...slot } }, lost };
  warnings.push({ kind: 'crop-too-large', photoId: photo.id, lost });
  const dest = fitCentered(photo.width, photo.height, slot);
  return { placement: { photoId: photo.id, source: wholePhoto(photo), dest }, lost: 0 };
}
