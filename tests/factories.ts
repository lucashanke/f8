import { single, type CarouselSlide } from '../src/lib/carousel';
import { makePhoto } from '../src/lib/layout/layout';
import type { Anchor, Photo } from '../src/lib/layout/types';

/** A 3:2 landscape, 6000x4000. */
export const landscape = (id: string, anchor?: Anchor) => makePhoto(id, 6000, 4000, anchor);
/** A 2:3 portrait, 4000x6000. */
export const portrait = (id: string, anchor?: Anchor) => makePhoto(id, 4000, 6000, anchor);

/** A single slide whose id is its photo's id, for readable assertions. */
export const singleOf = (photo: Photo): CarouselSlide => single(photo, photo.id);

/** A pair slide whose id is its photo ids joined. */
export const pairOf = (a: Photo, b: Photo): CarouselSlide => ({ id: `${a.id}+${b.id}`, kind: 'pair', photos: [a, b] });
