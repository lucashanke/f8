import { makePhoto, wholePhoto } from './layout/layout';
import type { Photo } from './layout/types';
import type { PreviewImage } from './render/preview';
import { resample, shrinkToFit } from './render/resample';

/** Sharp in the full-width preview on a 3x phone; ~4 MB per photo. */
const PREVIEW_LONG_SIDE = 1200;
/** Enough for list thumbnails and the grid tile; redraws stay cheap. */
const THUMB_LONG_SIDE = 320;

export type BitmapPreview = PreviewImage & { image: ImageBitmap };

export interface DecodedPhoto {
  photo: Photo;
  /** Smallest first. */
  previews: BitmapPreview[];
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
      previews: [
        { image: small.transferToImageBitmap(), scale: thumbSize.width / photo.width },
        { image: large.transferToImageBitmap(), scale: size.width / photo.width },
      ],
    };
  } finally {
    bitmap.close();
  }
};

/** "IMG_1234.JPG" -> "IMG_1234". */
export function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || fileName;
}
