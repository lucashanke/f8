import { describe, expect, it } from 'vitest';
import { MAX_BORDER } from '../src/lib/layout/frame';
import { DEFAULT_SETTINGS, SHARPEN, parseSettings } from '../src/lib/settings';

describe('defaults', () => {
  it('match the defaults: 3:4, 43 px (margin 0.04), warm off-white, standard sharpening', () => {
    expect(DEFAULT_SETTINGS).toEqual({ ratio: '3:4', border: 43, color: '#f6f3ec', sharpen: 'standard' });
  });

  it('sharpening presets match the original script (radius, percent / 100, threshold)', () => {
    expect(SHARPEN).toEqual({
      none: null,
      low: { radius: 0.6, amount: 0.4, threshold: 2 },
      standard: { radius: 0.8, amount: 0.65, threshold: 2 },
      high: { radius: 1.0, amount: 0.95, threshold: 2 },
    });
  });
});

describe('parseSettings', () => {
  it('round-trips valid settings', () => {
    const s = { ratio: '4:5', border: 54, color: '#123abc', sharpen: 'high' } as const;
    expect(parseSettings(JSON.stringify(s))).toEqual(s);
  });

  it('uses defaults for nothing stored, corrupt JSON, or a non-object', () => {
    for (const stored of [null, '', '{nope', 'null', '42', '"x"', '[]']) {
      expect(parseSettings(stored)).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('replaces each invalid field with its default, keeping the valid ones', () => {
    expect(parseSettings(JSON.stringify({ ratio: '1:1', border: 54, color: 'red', sharpen: 'max' }))).toEqual({
      ...DEFAULT_SETTINGS,
      border: 54,
    });
  });

  it.each([-1, 66, 43.5, '43', null])('rejects border %s', (border) => {
    expect(parseSettings(JSON.stringify({ border })).border).toBe(DEFAULT_SETTINGS.border);
  });

  it('accepts borders from 0 to 65 px', () => {
    expect(parseSettings(JSON.stringify({ border: 0 })).border).toBe(0);
    expect(parseSettings(JSON.stringify({ border: MAX_BORDER })).border).toBe(65);
  });

  it('normalises colour to lowercase and rejects short or named colours', () => {
    expect(parseSettings(JSON.stringify({ color: '#ABCDEF' })).color).toBe('#abcdef');
    expect(parseSettings(JSON.stringify({ color: '#fff' })).color).toBe(DEFAULT_SETTINGS.color);
    expect(parseSettings(JSON.stringify({ color: 'white' })).color).toBe(DEFAULT_SETTINGS.color);
  });

  it('ignores inherited keys like toString or __proto__', () => {
    expect(parseSettings(JSON.stringify({ ratio: 'toString', sharpen: '__proto__' }))).toEqual(DEFAULT_SETTINGS);
  });
});
