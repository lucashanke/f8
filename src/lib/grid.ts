import { RATIOS } from './layout/frame';

/** Instagram's profile grid shows every post as a 3:4 tile. */
export const GRID_TILE_RATIO = RATIOS['3:4'];

/**
 * How much of a width x height post the 3:4 profile tile cuts off each side
 * (tiles fill like object-fit: cover, centred).
 */
export function gridTrim(width: number, height: number): { x: number; y: number } {
  const ratio = width / height;
  if (ratio > GRID_TILE_RATIO) return { x: (width - height * GRID_TILE_RATIO) / 2, y: 0 };
  return { x: 0, y: (height - width / GRID_TILE_RATIO) / 2 };
}
