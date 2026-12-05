import { describe, expect, it } from 'vitest';
import { cropToRatio, fitCentered, fitIn, floorDiv, pyRound } from '../../src/lib/layout/math';

describe('pyRound (Python round: ties to even)', () => {
  it.each([
    [0.5, 0],
    [1.5, 2],
    [2.5, 2],
    [3.5, 4],
    [40.5, 40],
    [41.5, 42],
    [248.5, 248],
    [43.2, 43],
    [43.7, 44],
    [0.49999999999999994, 0],
    [7, 7],
    [0, 0],
  ])('pyRound(%d) = %d', (x, expected) => {
    expect(pyRound(x)).toBe(expected);
  });
});

describe('floorDiv', () => {
  it.each([
    [7, 2, 3],
    [6, 2, 3],
    [0, 2, 0],
    [-1, 2, -1],
    [1311, 2, 655],
  ])('%d // %d = %d', (a, b, expected) => {
    expect(floorDiv(a, b)).toBe(expected);
  });
});

describe('cropToRatio', () => {
  it('trims the sides of a too-wide image, always centred', () => {
    for (const anchor of ['top', 'center', 'bottom'] as const) {
      expect(cropToRatio(6000, 4000, 1, anchor)).toEqual({
        rect: { x: 1000, y: 0, width: 4000, height: 4000 },
        lost: 1 - 4000 / 6000,
      });
    }
  });

  it('trims the top/bottom of a too-tall image according to the anchor', () => {
    expect(cropToRatio(4000, 6000, 1, 'top').rect).toEqual({ x: 0, y: 0, width: 4000, height: 4000 });
    expect(cropToRatio(4000, 6000, 1, 'center').rect).toEqual({ x: 0, y: 1000, width: 4000, height: 4000 });
    expect(cropToRatio(4000, 6000, 1, 'bottom').rect).toEqual({ x: 0, y: 2000, width: 4000, height: 4000 });
  });

  it('keeps an image already at the ratio whole, with nothing lost', () => {
    expect(cropToRatio(3000, 4000, 0.75, 'center')).toEqual({
      rect: { x: 0, y: 0, width: 3000, height: 4000 },
      lost: 0,
    });
  });

  it('floors an odd leftover so the extra pixel is trimmed from the far side', () => {
    expect(cropToRatio(5, 2, 1, 'center').rect).toEqual({ x: 1, y: 0, width: 2, height: 2 });
    expect(cropToRatio(2, 5, 1, 'center').rect).toEqual({ x: 0, y: 1, width: 2, height: 2 });
  });
});

describe('fitIn', () => {
  it('is limited by width for a wide image', () => {
    expect(fitIn(6000, 4000, 994, 1354)).toEqual([994, 663]);
  });

  it('is limited by height for a tall image (338.5 rounds to even)', () => {
    expect(fitIn(2000, 8000, 994, 1354)).toEqual([338, 1354]);
  });

  it('scales up small images', () => {
    expect(fitIn(100, 100, 994, 1354)).toEqual([994, 994]);
  });
});

describe('fitCentered', () => {
  it('centres the fitted image in the box, offset by the box origin', () => {
    expect(fitCentered(6000, 4000, { x: 43, y: 43, width: 994, height: 1354 })).toEqual({
      x: 43,
      y: 388,
      width: 994,
      height: 663,
    });
  });

  it('puts an odd leftover pixel on the right/bottom', () => {
    expect(fitCentered(1, 1, { x: 0, y: 0, width: 5, height: 2 })).toEqual({ x: 1, y: 0, width: 2, height: 2 });
  });
});
