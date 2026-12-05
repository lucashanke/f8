export type Anchor = 'top' | 'center' | 'bottom';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Width and height are after EXIF rotation. */
export interface Photo {
  id: string;
  width: number;
  height: number;
  anchor: Anchor;
}

export type Slide =
  | { kind: 'single'; photo: Photo }
  | { kind: 'pair'; photos: readonly [Photo, Photo] };

/** Draw `source` (photo pixels) into `dest` (canvas pixels). */
export interface Placement {
  photoId: string;
  source: Rect;
  dest: Rect;
}

export type LayoutWarning =
  | { kind: 'single-landscape'; photoId: string }
  | { kind: 'crop-too-large'; photoId: string; lost: number }
  | { kind: 'side-by-side'; photoIds: readonly [string, string] };

export interface SlideLayout {
  width: number;
  height: number;
  placements: Placement[];
  warnings: LayoutWarning[];
  /** Largest fraction trimmed from any photo on the slide (0 when nothing was cropped). */
  trimmed: number;
}
