import type { Rect, SlideLayout } from '../layout/types';

/** A downscaled copy of a photo: `scale` preview pixels per original pixel. */
export interface PreviewImage {
  image: CanvasImageSource;
  scale: number;
}

/** Previews of one photo, smallest first. */
export type PreviewSet = readonly PreviewImage[];

/** The smallest preview with at least `needed` pixels per original pixel, else the largest. */
export function pickPreview<P extends PreviewImage>(previews: readonly P[], needed: number): P | undefined {
  return previews.find((p) => p.scale >= needed) ?? previews.at(-1);
}

function scaleRect(r: Rect, k: number): Rect {
  return { x: r.x * k, y: r.y * k, width: r.width * k, height: r.height * k };
}

/**
 * Draw a slide for on-screen preview. `scale` maps canvas pixels (1080 wide)
 * to output pixels. Layout coordinates refer to the original photo, so each
 * source rect is mapped onto whichever preview is sharp enough at this size.
 */
export function drawSlide(
  ctx: CanvasRenderingContext2D,
  layout: SlideLayout,
  previewsOf: (photoId: string) => PreviewSet,
  color: string,
  scale: number,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  for (const { photoId, source, dest } of layout.placements) {
    const preview = pickPreview(previewsOf(photoId), (dest.width * scale) / source.width);
    if (!preview) continue;
    const s = scaleRect(source, preview.scale);
    const d = scaleRect(dest, scale);
    ctx.drawImage(preview.image, s.x, s.y, s.width, s.height, d.x, d.y, d.width, d.height);
  }
}
