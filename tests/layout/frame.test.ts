import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BORDER,
  MAX_BORDER,
  borderFromMargin,
  isValidBorder,
  makeFrame,
} from '../../src/lib/layout/frame';

describe('borderFromMargin', () => {
  it.each([
    [0, 0],
    [0.01, 11],
    [0.0125, 14],
    [0.0375, 40],
    [0.04, 43],
    [0.05, 54],
    [0.06, 65],
  ])('margin %d is a %d px border, rounded like Python', (margin, border) => {
    expect(borderFromMargin(margin)).toBe(border);
  });

  it('gives the brief’s default and maximum', () => {
    expect(DEFAULT_BORDER).toBe(43);
    expect(MAX_BORDER).toBe(65);
  });
});

describe('makeFrame', () => {
  it.each([
    ['3:4', 1440],
    ['4:5', 1350],
  ] as const)('%s is 1080 wide and %d tall', (ratio, height) => {
    expect(makeFrame({ ratio, border: 43 })).toMatchObject({ width: 1080, height });
  });

  it('puts the window inside the border on every side, for every slider position', () => {
    for (let border = 0; border <= MAX_BORDER; border++) {
      expect(makeFrame({ ratio: '3:4', border }).window).toEqual({
        x: border,
        y: border,
        width: 1080 - 2 * border,
        height: 1440 - 2 * border,
      });
    }
  });

  it.each([-1, 66, 43.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects border %d', (border) => {
    expect(isValidBorder(border)).toBe(false);
    expect(() => makeFrame({ ratio: '3:4', border })).toThrow(RangeError);
  });

  it('rejects non-numbers as a border', () => {
    expect(isValidBorder('43')).toBe(false);
    expect(isValidBorder(null)).toBe(false);
  });

  it.each([-0.1, Number.NaN])('rejects max crop %d', (maxCrop) => {
    expect(() => makeFrame({ ratio: '3:4', border: 43, maxCrop })).toThrow(RangeError);
  });

  it('defaults max crop to 15%', () => {
    expect(makeFrame({ ratio: '3:4', border: 43 }).maxCrop).toBe(0.15);
  });
});
