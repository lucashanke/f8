/**
 * Dragging a slide over another row: the middle band pairs, the edges reorder.
 *
 *   ┌──────────────┐  top 30%     reorder (go above)
 *   │░░░░░░░░░░░░░░│  middle 40%  pair with this row
 *   └──────────────┘  bottom 30%  reorder (go below)
 *
 * SortableJS gets the same split through `invertSwap`, which only moves the
 * dragged row when the pointer is within REORDER_EDGES / 2 of an edge.
 */
export const PAIR_BAND = 0.4;
export const REORDER_EDGES = 1 - PAIR_BAND;

export type DropZone = 'before' | 'pair' | 'after';

/** Where `y` falls on a row spanning `top` to `top + height`. */
export function dropZone(y: number, top: number, height: number): DropZone {
  const t = (y - top) / height;
  if (t < REORDER_EDGES / 2) return 'before';
  if (t > 1 - REORDER_EDGES / 2) return 'after';
  return 'pair';
}
