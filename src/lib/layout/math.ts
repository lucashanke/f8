import type { Anchor, Rect } from './types';

/**
 * Python's round(): ties go to the even integer (round(40.5) == 40).
 * Math.round sends ties up, which would shift pixels against the original script.
 */
export function pyRound(x: number): number {
  const floor = Math.floor(x);
  if (x - floor === 0.5) return floor % 2 === 0 ? floor : floor + 1;
  return Math.round(x);
}

/** Python's `a // b` for numbers. */
export function floorDiv(a: number, b: number): number {
  return Math.floor(a / b);
}

/**
 * Crop a width x height image to `ratio` (width / height).
 * Returns the kept rectangle and the fraction of the cropped dimension removed.
 * The anchor picks what survives a vertical crop; horizontal crops are centred.
 */
export function cropToRatio(
  width: number,
  height: number,
  ratio: number,
  anchor: Anchor,
): { rect: Rect; lost: number } {
  if (width / height > ratio) {
    const w = pyRound(height * ratio);
    return { rect: { x: floorDiv(width - w, 2), y: 0, width: w, height }, lost: 1 - w / width };
  }
  const h = pyRound(width / ratio);
  const y = anchor === 'top' ? 0 : anchor === 'bottom' ? height - h : floorDiv(height - h, 2);
  return { rect: { x: 0, y, width, height: h }, lost: 1 - h / height };
}

/** Largest size with the image's aspect ratio that fits inside the box. */
export function fitIn(width: number, height: number, boxWidth: number, boxHeight: number): [number, number] {
  const scale = Math.min(boxWidth / width, boxHeight / height);
  return [pyRound(width * scale), pyRound(height * scale)];
}

/** Fit a width x height image inside `box`, centred (leftover pixel goes right/below). */
export function fitCentered(width: number, height: number, box: Rect): Rect {
  const [w, h] = fitIn(width, height, box.width, box.height);
  return { x: box.x + floorDiv(box.width - w, 2), y: box.y + floorDiv(box.height - h, 2), width: w, height: h };
}
