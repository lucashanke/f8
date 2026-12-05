import { fitIn } from '../layout/math';
import type { Rect } from '../layout/types';

export interface Size {
  width: number;
  height: number;
}

/**
 * Sizes to draw through when shrinking width x height to target: halve while the
 * result stays at least the target size, then one final resize of less than 2x.
 * Canvas smoothing only blends neighbouring pixels, so a single big shrink skips
 * source pixels and aliases; halving averages every one of them.
 *
 *   7728x5152 ─½→ 3864x2576 ─½→ 1932x1288 ─final→ 994x663
 */
export function halvingSteps(width: number, height: number, target: Size): Size[] {
  const steps: Size[] = [];
  let w = width;
  let h = height;
  while (w >= target.width * 2 && h >= target.height * 2) {
    w = Math.round(w / 2);
    h = Math.round(h / 2);
    steps.push({ width: w, height: h });
  }
  steps.push(target);
  return steps;
}

/** Largest size within `longSide` on its longer side, never upscaling or reaching 0. */
export function shrinkToFit(width: number, height: number, longSide: number): Size {
  const box = Math.min(longSide, Math.max(width, height));
  const [w, h] = fitIn(width, height, box, box);
  return { width: Math.max(1, w), height: Math.max(1, h) };
}

/** High-quality downscale of `source` (a region of `image`) into a new canvas of `target` size. */
export function resample(image: CanvasImageSource, source: Rect, target: Size): OffscreenCanvas {
  let canvas: OffscreenCanvas | undefined;
  let rect = source;
  for (const step of halvingSteps(source.width, source.height, target)) {
    const next = new OffscreenCanvas(step.width, step.height);
    const ctx = next.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas ?? image, rect.x, rect.y, rect.width, rect.height, 0, 0, step.width, step.height);
    // Free our own intermediate right away: iOS releases canvas memory lazily otherwise.
    if (canvas) canvas.width = canvas.height = 0;
    canvas = next;
    rect = { x: 0, y: 0, ...step };
  }
  return canvas!;
}
