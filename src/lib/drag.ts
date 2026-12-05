/**
 * Dragging a slide over another: the middle band pairs, the edges reorder.
 * Down the list's rows, or across the contact sheet's prints:
 *
 *   ┌──────────────┐  first 30%   reorder (go before)
 *   │░░░░░░░░░░░░░░│  middle 40%  pair with this slide
 *   └──────────────┘  last 30%    reorder (go after)
 *
 * SortableJS gets the same split through `invertSwap`, which only moves the
 * dragged row when the pointer is within REORDER_EDGES / 2 of an edge.
 */
export const PAIR_BAND = 0.4;
export const REORDER_EDGES = 1 - PAIR_BAND;

export type DropZone = 'before' | 'pair' | 'after';

/** Where `at` falls on a slide spanning `start` to `start + size`, along the way they run. */
export function dropZone(at: number, start: number, size: number): DropZone {
  const t = (at - start) / size;
  if (t < REORDER_EDGES / 2) return 'before';
  if (t > 1 - REORDER_EDGES / 2) return 'after';
  return 'pair';
}
