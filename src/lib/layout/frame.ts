import { pyRound } from './math';
import type { Rect } from './types';

export const RATIOS = { '3:4': 3 / 4, '4:5': 4 / 5 } as const;
export type Ratio = keyof typeof RATIOS;

export const CANVAS_WIDTH = 1080;
export const MAX_CROP = 0.15;

/** The original script's --margin is a fraction of the width; the border is that, rounded to whole px. */
export function borderFromMargin(margin: number): number {
  return pyRound(margin * CANVAS_WIDTH);
}

/** The 0 to 0.06 margin range, in px: 0 to 65. */
export const MAX_BORDER = borderFromMargin(0.06);
/** The script's default margin of 0.04: 43 px. */
export const DEFAULT_BORDER = borderFromMargin(0.04);

/**
 *   ┌──────────── width ────────────┐
 *   │ border                        │
 *   │   ┌─── window ────────────┐   │
 *   │   │                       │   │ height
 *   │   │                       │   │
 *   │   └───────────────────────┘   │
 *   │                               │
 *   └───────────────────────────────┘
 */
export interface Frame {
  width: number;
  height: number;
  border: number;
  window: Rect;
  maxCrop: number;
}

export interface FrameSpec {
  ratio: Ratio;
  /** Whole px, 0 to MAX_BORDER. */
  border: number;
  maxCrop?: number;
}

export function isValidBorder(border: unknown): border is number {
  return Number.isInteger(border) && (border as number) >= 0 && (border as number) <= MAX_BORDER;
}

export function makeFrame({ ratio, border, maxCrop = MAX_CROP }: FrameSpec): Frame {
  if (!isValidBorder(border)) throw new RangeError(`Invalid border: ${border}`);
  if (!(maxCrop >= 0)) throw new RangeError(`Invalid max crop: ${maxCrop}`);
  const width = CANVAS_WIDTH;
  const height = pyRound(width / RATIOS[ratio]);
  const window = { x: border, y: border, width: width - 2 * border, height: height - 2 * border };
  return { width, height, border, window, maxCrop };
}
