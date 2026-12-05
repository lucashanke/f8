import { resample, shrinkToFit } from './render/resample';

/**
 * The pixel side of importing a photo. Needs no DOM, so it runs in the import
 * worker (decode-worker.ts), and export uses decodeOriented too.
 */

/** Sharp in the full-width preview on a 3x phone; ~4 MB per photo. */
const PREVIEW_LONG_SIDE = 1200;
/** Enough for list thumbnails; redraws stay cheap. */
const THUMB_LONG_SIDE = 320;
/** Previews are only ever shown downscaled; artefacts at this quality don't survive that. */
const PREVIEW_QUALITY = 0.9;

/** What the pixel work produces, before any DOM is involved: it runs in a worker or on the main thread. */
export interface EncodedPhoto {
  width: number;
  height: number;
  /** JPEG previews, smallest first, with preview pixels per original pixel. */
  previews: { blob: Blob; scale: number }[];
}

/**
 * Decode with EXIF rotation applied. Import and export both use this, so the
 * size the layout is computed from is the size export draws from.
 */
export const decodeOriented = (file: Blob): Promise<ImageBitmap> =>
  createImageBitmap(file, { imageOrientation: 'from-image' });

/** Decode a file at full size and encode small previews of it. Needs no DOM, so it runs in a worker. */
export async function encodePreviews(file: Blob): Promise<EncodedPhoto> {
  const bitmap = await decodeOriented(file);
  try {
    const { width, height } = bitmap;
    const size = shrinkToFit(width, height, PREVIEW_LONG_SIDE);
    const large = resample(bitmap, { x: 0, y: 0, width, height }, size);
    const thumbSize = shrinkToFit(size.width, size.height, THUMB_LONG_SIDE);
    const small = resample(large, { x: 0, y: 0, ...size }, thumbSize);
    return {
      width,
      height,
      previews: await Promise.all([toJpeg(small, thumbSize.width / width), toJpeg(large, size.width / width)]),
    };
  } finally {
    bitmap.close();
  }
}

async function toJpeg(canvas: OffscreenCanvas, scale: number): Promise<{ blob: Blob; scale: number }> {
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: PREVIEW_QUALITY });
  canvas.width = canvas.height = 0;
  return { blob, scale };
}

/** Request and reply of the import worker; `id` pairs them up. */
export type DecodeRequest = { id: number; file: Blob };
export type DecodeResponse = { id: number; ok: true; photo: EncodedPhoto } | { id: number; ok: false; message: string };
