import { describe, expect, it } from 'vitest';
import { makeFrame } from '../../src/lib/layout/frame';
import { layoutSlide, makePhoto as photo } from '../../src/lib/layout/layout';
import { landscape, portrait } from '../factories';

// The reference numbers from BRIEF.md (4:5 pair corrected per PLAN.md).


describe('3:4 frame with a 43 px border (margin 0.04)', () => {
  const frame = makeFrame({ ratio: '3:4', border: 43 });

  it('is 1080x1440 with a 43 px border and a 994x1354 window', () => {
    expect(frame).toEqual({
      width: 1080,
      height: 1440,
      border: 43,
      window: { x: 43, y: 43, width: 994, height: 1354 },
      maxCrop: 0.15,
    });
  });

  it('crops a 2:3 portrait to fill the window, trimming ~9.2% of its height', () => {
    const layout = layoutSlide({ kind: 'single', photo: portrait('p') }, frame);
    expect(layout.placements).toEqual([
      {
        photoId: 'p',
        source: { x: 0, y: 275, width: 4000, height: 5449 },
        dest: { x: 43, y: 43, width: 994, height: 1354 },
      },
    ]);
    expect(layout.trimmed).toBeCloseTo(0.0918, 4);
    expect(layout.warnings).toEqual([]);
  });

  it.each([
    ['top', 0],
    ['center', 275],
    ['bottom', 551],
  ] as const)('anchors a portrait crop to the %s', (anchor, y) => {
    const layout = layoutSlide({ kind: 'single', photo: portrait('p', anchor) }, frame);
    expect(layout.placements[0]!.source).toEqual({ x: 0, y, width: 4000, height: 5449 });
  });

  it('stacks a 3:2 pair in 994x655 (top) and 994x656 (bottom) slots, first photo on top', () => {
    const layout = layoutSlide({ kind: 'pair', photos: [landscape('a'), landscape('b')] }, frame);
    expect(layout.placements.map((p) => [p.photoId, p.dest])).toEqual([
      ['a', { x: 43, y: 43, width: 994, height: 655 }],
      ['b', { x: 43, y: 741, width: 994, height: 656 }],
    ]);
    expect(layout.trimmed).toBeCloseTo(0.0115, 4);
    expect(layout.warnings).toEqual([]);
  });

  it('places a single 3:2 landscape uncropped at 994x663, y = 388, with a warning', () => {
    const layout = layoutSlide({ kind: 'single', photo: landscape('l') }, frame);
    expect(layout.placements).toEqual([
      {
        photoId: 'l',
        source: { x: 0, y: 0, width: 6000, height: 4000 },
        dest: { x: 43, y: 388, width: 994, height: 663 },
      },
    ]);
    expect(layout.warnings).toEqual([{ kind: 'single-landscape', photoId: 'l' }]);
    expect(layout.trimmed).toBe(0);
  });

  it('puts two portraits side by side at the same height, one border apart, with a warning', () => {
    const layout = layoutSlide({ kind: 'pair', photos: [portrait('a'), portrait('b')] }, frame);
    const [a, b] = layout.placements.map((p) => p.dest);
    expect(a!.height).toBe(b!.height);
    expect(b!.x - (a!.x + a!.width)).toBe(43);
    expect(layout.placements.map((p) => p.source)).toEqual([
      { x: 0, y: 0, width: 4000, height: 6000 },
      { x: 0, y: 0, width: 4000, height: 6000 },
    ]);
    expect(layout.warnings).toEqual([{ kind: 'side-by-side', photoIds: ['a', 'b'] }]);
  });

  it('bands a panorama in a pair instead of cropping past 15%, and warns', () => {
    const pano = photo('pano', 8000, 2000);
    const layout = layoutSlide({ kind: 'pair', photos: [pano, landscape('b')] }, frame);
    expect(layout.placements[0]).toEqual({
      photoId: 'pano',
      source: { x: 0, y: 0, width: 8000, height: 2000 },
      dest: { x: 43, y: 246, width: 994, height: 248 }, // 248.5 rounds to even, as in Python
    });
    expect(layout.warnings).toEqual([{ kind: 'crop-too-large', photoId: 'pano', lost: expect.closeTo(0.6206, 4) }]);
  });
});

describe('4:5 frame with a 43 px border (margin 0.04)', () => {
  const frame = makeFrame({ ratio: '4:5', border: 43 });

  it('is 1080x1350 with a 994x1264 window', () => {
    expect(frame).toMatchObject({ width: 1080, height: 1350, border: 43, window: { x: 43, y: 43, width: 994, height: 1264 } });
  });

  it('crops a stacked 3:2 pair ~8% to fill 994x610 and 994x611 slots (follows ig_pad.py, not the brief)', () => {
    const layout = layoutSlide({ kind: 'pair', photos: [landscape('a'), landscape('b')] }, frame);
    expect(layout.placements.map((p) => p.dest)).toEqual([
      { x: 43, y: 43, width: 994, height: 610 },
      { x: 43, y: 696, width: 994, height: 611 },
    ]);
    expect(layout.trimmed).toBeCloseTo(0.0795, 4);
    expect(layout.warnings).toEqual([]);
  });
});

describe('the sample photos', () => {
  it('1.jpg (3770x5655 portrait) fills the 3:4 window', () => {
    const layout = layoutSlide(
      { kind: 'single', photo: photo('1', 3770, 5655) },
      makeFrame({ ratio: '3:4', border: 43 }),
    );
    expect(layout.placements[0]!.dest).toEqual({ x: 43, y: 43, width: 994, height: 1354 });
    expect(layout.warnings).toEqual([]);
  });

  it('8.jpg (7728x5152 landscape) alone is banded and warned', () => {
    const layout = layoutSlide(
      { kind: 'single', photo: photo('8', 7728, 5152) },
      makeFrame({ ratio: '3:4', border: 43 }),
    );
    expect(layout.placements[0]!.dest).toEqual({ x: 43, y: 388, width: 994, height: 663 });
    expect(layout.warnings).toEqual([{ kind: 'single-landscape', photoId: '8' }]);
  });
});
