import { makePhoto, wholePhoto } from './layout/layout';
import type { Photo } from './layout/types';
import type { PreviewImage } from './render/preview';
import { resample, shrinkToFit } from './render/resample';

/** Sharp in the full-width preview on a 3x phone; ~4 MB per photo. */
const PREVIEW_LONG_SIDE = 1200;
/** Enough for list thumbnails; redraws stay cheap. */
const THUMB_LONG_SIDE = 320;
/** Previews are only ever shown downscaled; artefacts at this quality don't survive that. */
const PREVIEW_QUALITY = 0.9;

/**
 * A preview kept as a small JPEG behind an <img>. iOS may drop the GPU memory
 * of a long-lived ImageBitmap or canvas (under memory pressure, or while the
 * photo picker has Safari in the background), which then draws as nothing; an
 * image element just decodes its bytes again.
 */
export interface StoredPreview extends PreviewImage {
  image: HTMLImageElement;
  release(): void;
}

export interface DecodedPhoto {
  photo: Photo;
  /** Smallest first. */
  previews: StoredPreview[];
}

export type Decoder = (file: File, id: string) => Promise<DecodedPhoto>;

/**
 * Decode with EXIF rotation applied. Import and export both use this, so the
 * size the layout is computed from is the size export draws from.
 */
export const decodeOriented = (file: Blob): Promise<ImageBitmap> =>
  createImageBitmap(file, { imageOrientation: 'from-image' });

/** Decode a file and keep only small previews; the full-resolution pixels are read again from the file at export time. */
export const decodePhoto: Decoder = async (file, id) => {
  const bitmap = await decodeOriented(file);
  try {
    const photo = makePhoto(id, bitmap.width, bitmap.height);
    const size = shrinkToFit(photo.width, photo.height, PREVIEW_LONG_SIDE);
    const large = resample(bitmap, wholePhoto(photo), size);
    const thumbSize = shrinkToFit(size.width, size.height, THUMB_LONG_SIDE);
    const small = resample(large, { x: 0, y: 0, ...size }, thumbSize);
    return {
      photo,
      previews: await Promise.all([
        store(small, thumbSize.width / photo.width),
        store(large, size.width / photo.width),
      ]),
    };
  } finally {
    bitmap.close();
  }
};

async function store(canvas: OffscreenCanvas, scale: number): Promise<StoredPreview> {
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: PREVIEW_QUALITY });
  canvas.width = canvas.height = 0;
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  return { image, scale, release: () => URL.revokeObjectURL(url) };
}

/** "IMG_1234.JPG" -> "IMG_1234". */
export function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || fileName;
}
