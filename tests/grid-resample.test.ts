import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gridTrim } from '../src/lib/grid';
import { makeFrame } from '../src/lib/layout/frame';
import { halvingSteps, shrinkToFit } from '../src/lib/render/resample';

describe('gridTrim', () => {
  it('trims nothing from a 3:4 post', () => {
    expect(gridTrim(1080, 1440)).toEqual({ x: 0, y: 0 });
  });

  it('trims ~34 px from each side of a 4:5 post, leaving ~9 px of the 43 px border', () => {
    const { width, height, border } = makeFrame({ ratio: '4:5', border: 43 });
    const trim = gridTrim(width, height);
    expect(trim).toEqual({ x: 33.75, y: 0 });
    expect(border - trim.x).toBe(9.25);
  });

  it('trims top and bottom from a post taller than 3:4', () => {
    expect(gridTrim(1080, 1920)).toEqual({ x: 0, y: 240 });
  });
});

describe('halvingSteps', () => {
  it('halves the 8.jpg landscape twice, then resizes to the window', () => {
    expect(halvingSteps(7728, 5152, { width: 994, height: 663 })).toEqual([
      { width: 3864, height: 2576 },
      { width: 1932, height: 1288 },
      { width: 994, height: 663 },
    ]);
  });

  it('goes straight to the target when shrinking less than 2x or enlarging', () => {
    expect(halvingSteps(1500, 1000, { width: 994, height: 663 })).toEqual([{ width: 994, height: 663 }]);
    expect(halvingSteps(500, 300, { width: 994, height: 663 })).toEqual([{ width: 994, height: 663 }]);
  });

  it('never shrinks any step by 2x or more, and ends exactly at the target', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20000 }),
        fc.integer({ min: 1, max: 20000 }),
        fc.integer({ min: 1, max: 2000 }),
        fc.integer({ min: 1, max: 2000 }),
        (w, h, tw, th) => {
          const steps = halvingSteps(w, h, { width: tw, height: th });
          expect(steps.at(-1)).toEqual({ width: tw, height: th });
          let prev = { width: w, height: h };
          for (const step of steps) {
            expect(step.width).toBeGreaterThanOrEqual(Math.min(tw, prev.width / 2 - 1));
            expect(step.height).toBeGreaterThanOrEqual(Math.min(th, prev.height / 2 - 1));
            prev = step;
          }
          // the final resize shrinks by less than 2x (+ rounding)
          const before = steps.at(-2) ?? { width: w, height: h };
          expect(before.width < tw * 2 + 1 || before.height < th * 2 + 1).toBe(true);
        },
      ),
    );
  });
});

describe('shrinkToFit', () => {
  it('limits the long side and keeps the aspect ratio', () => {
    expect(shrinkToFit(7728, 5152, 1200)).toEqual({ width: 1200, height: 800 });
    expect(shrinkToFit(3770, 5655, 1200)).toEqual({ width: 800, height: 1200 });
  });

  it('never upscales and never returns 0', () => {
    expect(shrinkToFit(640, 480, 1200)).toEqual({ width: 640, height: 480 });
    expect(shrinkToFit(10000, 1, 1200)).toEqual({ width: 1200, height: 1 });
  });
});
