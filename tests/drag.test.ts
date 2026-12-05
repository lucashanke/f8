import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PAIR_BAND, REORDER_EDGES, dropZone } from '../src/lib/drag';

describe('dropZone', () => {
  it('splits a 100 px row 30 / 40 / 30', () => {
    expect(dropZone(100, 100, 100)).toBe('before');
    expect(dropZone(129, 100, 100)).toBe('before');
    expect(dropZone(130, 100, 100)).toBe('pair');
    expect(dropZone(150, 100, 100)).toBe('pair');
    expect(dropZone(170, 100, 100)).toBe('pair');
    expect(dropZone(171, 100, 100)).toBe('after');
    expect(dropZone(199, 100, 100)).toBe('after');
  });

  it('splits a print across the same way, left to right', () => {
    expect(dropZone(211, 200, 40)).toBe('before');
    expect(dropZone(220, 200, 40)).toBe('pair');
    expect(dropZone(229, 200, 40)).toBe('after');
  });

  it('treats points outside the row as before or after it', () => {
    expect(dropZone(50, 100, 100)).toBe('before');
    expect(dropZone(250, 100, 100)).toBe('after');
  });

  it('keeps the bands complementary, matching what Sortable is told', () => {
    expect(PAIR_BAND + REORDER_EDGES).toBe(1);
  });

  it('never decreases going down a row: before, then pair, then after', () => {
    const order = { before: 0, pair: 1, after: 2 };
    fc.assert(
      fc.property(fc.double({ min: -500, max: 500, noNaN: true }), fc.double({ min: 1, max: 400, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (top, height, a, b) => {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        return order[dropZone(top + lo * height, top, height)] <= order[dropZone(top + hi * height, top, height)];
      }),
    );
  });

  it('the pair band is the middle PAIR_BAND of any row', () => {
    fc.assert(
      fc.property(fc.double({ min: -500, max: 500, noNaN: true }), fc.double({ min: 1, max: 400, noNaN: true }), (top, height) =>
        dropZone(top + height / 2, top, height) === 'pair' &&
        dropZone(top + height * (0.5 - PAIR_BAND / 2 - 0.01), top, height) === 'before' &&
        dropZone(top + height * (0.5 + PAIR_BAND / 2 + 0.01), top, height) === 'after',
      ),
    );
  });
});
