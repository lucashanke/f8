import { decodeOriented } from '../decode-pixels';
import { resample } from '../render/resample';
import type { ExportJob, ExportOptions, Renderer } from './pipeline';
import { unsharpMask } from './sharpen';

/**
 * Full-resolution rendering on OffscreenCanvas (main thread or worker). Each
 * photo is decoded just before it's drawn and freed right after, so a pair
 * never holds two full-size bitmaps at once.
 */
export const canvasRenderer: Renderer<OffscreenCanvas> = {
  async render(job: ExportJob, { color, sharpen }: ExportOptions) {
    const { layout } = job;
    const canvas = new OffscreenCanvas(layout.width, layout.height);
    // Drawing onto an sRGB canvas converts wide-gamut (Display P3) photos instead of clipping them.
    const ctx = canvas.getContext('2d', { colorSpace: 'srgb' })!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, layout.width, layout.height);

    for (const { photoId, source, dest } of layout.placements) {
      const photo = job.photos[photoId];
      if (!photo) throw new Error(`${job.name}: photo missing`);
      const bitmap = await decodeOriented(photo.file);
      let piece: OffscreenCanvas;
      try {
        if (bitmap.width !== photo.width || bitmap.height !== photo.height)
          throw new Error(
            `${job.name}: decoded as ${bitmap.width}x${bitmap.height}, expected ${photo.width}x${photo.height}`,
          );
        piece = resample(bitmap, source, { width: dest.width, height: dest.height });
      } finally {
        bitmap.close();
      }
      // Sharpen the photo alone, after resizing, so the border stays a flat colour.
      // The photo is opaque and fills dest exactly, so its pixels can go straight onto the slide.
      if (sharpen) {
        const pixels = piece.getContext('2d')!.getImageData(0, 0, dest.width, dest.height, { colorSpace: 'srgb' });
        unsharpMask(pixels.data, dest.width, dest.height, sharpen);
        ctx.putImageData(pixels, dest.x, dest.y);
      } else {
        ctx.drawImage(piece, dest.x, dest.y);
      }
      piece.width = piece.height = 0;
    }
    return canvas;
  },

  async encode(canvas, quality) {
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
    return new Uint8Array(await blob.arrayBuffer());
  },

  release(canvas) {
    canvas.width = canvas.height = 0;
  },
};
