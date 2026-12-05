import type { UnsharpMask } from './export/sharpen';
import { DEFAULT_BORDER, RATIOS, isValidBorder, type Ratio } from './layout/frame';

export type Sharpen = 'none' | 'low' | 'standard' | 'high';

/** Unsharp mask (radius px, amount, threshold), as the original script's SHARPEN presets. */
export const SHARPEN: Record<Sharpen, UnsharpMask | null> = {
  none: null,
  low: { radius: 0.6, amount: 0.4, threshold: 2 },
  standard: { radius: 0.8, amount: 0.65, threshold: 2 },
  high: { radius: 1.0, amount: 0.95, threshold: 2 },
};

export const COLOR_PRESETS = [
  { name: 'Off-white', value: '#f6f3ec' },
  { name: 'White', value: '#ffffff' },
  { name: 'Black', value: '#000000' },
] as const;

export interface Settings {
  ratio: Ratio;
  /** Border in whole px on the 1080 px canvas. */
  border: number;
  /** Lowercase #rrggbb. */
  color: string;
  sharpen: Sharpen;
}

export const DEFAULT_SETTINGS: Settings = {
  ratio: '3:4',
  border: DEFAULT_BORDER,
  color: COLOR_PRESETS[0].value,
  sharpen: 'standard',
};

export const SETTINGS_KEY = 'ig-frame:settings:v2';

const HEX = /^#[0-9a-f]{6}$/i;

/** Read stored settings, falling back to the default for anything missing or invalid. */
export function parseSettings(stored: string | null): Settings {
  let raw: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(stored ?? '{}');
    if (parsed && typeof parsed === 'object') raw = parsed as Record<string, unknown>;
  } catch {
    // corrupt storage: use defaults
  }
  const { ratio, border, color, sharpen } = raw;
  return {
    ratio: typeof ratio === 'string' && Object.hasOwn(RATIOS, ratio) ? (ratio as Ratio) : DEFAULT_SETTINGS.ratio,
    border: isValidBorder(border) ? border : DEFAULT_SETTINGS.border,
    color: typeof color === 'string' && HEX.test(color) ? color.toLowerCase() : DEFAULT_SETTINGS.color,
    sharpen: typeof sharpen === 'string' && Object.hasOwn(SHARPEN, sharpen) ? (sharpen as Sharpen) : DEFAULT_SETTINGS.sharpen,
  };
}
