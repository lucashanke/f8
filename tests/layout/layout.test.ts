import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_BORDER, makeFrame, type Frame, type Ratio } from '../../src/lib/layout/frame';
import {
  isLandscape,
  layoutSlide,
  makePhoto as photo,
  pairKind,
  slidePhotos,
  wholePhoto,
} from '../../src/lib/layout/layout';
import type { Anchor, Photo, Rect, Slide, SlideLayout } from '../../src/lib/layout/types';

describe('makePhoto', () => {
  it('defaults the anchor to centre', () => {
    expect(photo('a', 6000, 4000)).toEqual({ id: 'a', width: 6000, height: 4000, anchor: 'center' });
  });

  it.each([
    [0, 100],
    [100, 0],
    [-5, 100],
    [100.5, 100],
    [Number.NaN, 100],
    [Number.POSITIVE_INFINITY, 100],
  ])('rejects a %dx%d photo', (width, height) => {
    expect(() => photo('x', width, height)).toThrow(RangeError);
  });
});

describe('orientation and pairing', () => {
  it('treats only width > height as landscape (a square is portrait)', () => {
    expect(isLandscape(photo('a', 6000, 4000))).toBe(true);
    expect(isLandscape(photo('a', 4000, 6000))).toBe(false);
    expect(isLandscape(photo('a', 4000, 4000))).toBe(false);
  });

  it('stacks landscapes, puts portraits side by side, refuses a mix', () => {
    const l = photo('l', 6000, 4000);
    const p = photo('p', 4000, 6000);
    expect(pairKind(l, l)).toBe('stacked');
    expect(pairKind(p, p)).toBe('side-by-side');
    expect(pairKind(l, p)).toBe('mixed');
    expect(pairKind(p, l)).toBe('mixed');
  });

  it('throws when asked to lay out a mixed pair', () => {
    const slide: Slide = { kind: 'pair', photos: [photo('l', 6000, 4000), photo('p', 4000, 6000)] };
    expect(() => layoutSlide(slide, makeFrame({ ratio: '3:4', border: 43 }))).toThrow(/cannot share a frame/);
  });

  it('swapping a pair swaps which photo is on top', () => {
    const frame = makeFrame({ ratio: '3:4', border: 43 });
    const a = photo('a', 6000, 4000);
    const b = photo('b', 6000, 4000);
    const ab = layoutSlide({ kind: 'pair', photos: [a, b] }, frame);
    const ba = layoutSlide({ kind: 'pair', photos: [b, a] }, frame);
    expect(ab.placements.map((p) => p.photoId)).toEqual(['a', 'b']);
    expect(ba.placements.map((p) => p.photoId)).toEqual(['b', 'a']);
    expect(ba.placements.map((p) => p.dest)).toEqual(ab.placements.map((p) => p.dest));
  });

  it('returns placements that do not alias the frame', () => {
    const frame = makeFrame({ ratio: '3:4', border: 43 });
    const layout = layoutSlide({ kind: 'single', photo: photo('p', 4000, 6000) }, frame);
    layout.placements[0]!.dest.x = 999;
    expect(frame.window.x).toBe(43);
  });

  it('lists a slide’s photos in order', () => {
    const a = photo('a', 6000, 4000);
    const b = photo('b', 6000, 4000);
    expect(slidePhotos({ kind: 'single', photo: a })).toEqual([a]);
    expect(slidePhotos({ kind: 'pair', photos: [b, a] })).toEqual([b, a]);
  });
});

// Property tests: fast-check generates photos and settings, and on failure
// shrinks to the smallest counterexample and prints its seed.

const inside = (r: Rect, outer: Rect) =>
  r.x >= outer.x && r.y >= outer.y && r.x + r.width <= outer.x + outer.width && r.y + r.height <= outer.y + outer.height;

const isCropped = (p: Photo, source: Rect) => source.width !== p.width || source.height !== p.height;

const anchorArb = fc.constantFrom<Anchor>('top', 'center', 'bottom');

/** Long side 2 to 12000 px, short side down to 1/5 of it. A square counts as portrait. */
const photoArb = (id: string, landscape: boolean) =>
  fc
    .integer({ min: 2, max: 12000 })
    .chain((long) =>
      fc.tuple(
        fc.constant(long),
        fc.integer({ min: Math.ceil(long / 5), max: landscape ? long - 1 : long }),
        anchorArb,
      ),
    )
    .map(([long, short, anchor]) => (landscape ? photo(id, long, short, anchor) : photo(id, short, long, anchor)));

const slideArb: fc.Arbitrary<Slide> = fc.oneof(
  fc.boolean().chain((landscape) => photoArb('a', landscape).map((p): Slide => ({ kind: 'single', photo: p }))),
  fc.boolean().chain((landscape) =>
    fc.tuple(photoArb('a', landscape), photoArb('b', landscape)).map((photos): Slide => ({ kind: 'pair', photos })),
  ),
);

interface Run {
  frame: Frame;
  slide: Slide;
  photos: readonly Photo[];
  layout: SlideLayout;
}

const runArb: fc.Arbitrary<Run> = fc
  .record({
    ratio: fc.constantFrom<Ratio>('3:4', '4:5'),
    border: fc.integer({ min: 0, max: MAX_BORDER }),
    maxCrop: fc.constantFrom(0, 0.05, 0.15, 0.3, 1),
    slide: slideArb,
  })
  .map(({ ratio, border, maxCrop, slide }) => {
    const frame = makeFrame({ ratio, border, maxCrop });
    return { frame, slide, photos: slidePhotos(slide), layout: layoutSlide(slide, frame) };
  });

const holds = (predicate: (run: Run) => boolean | void) =>
  fc.assert(fc.property(runArb, predicate), { numRuns: 2000 });

describe('invariants over generated photos and settings', () => {
  it('always outputs a 1080 px wide canvas at the frame size', () => {
    holds(({ frame, layout }) => {
      expect([layout.width, layout.height]).toEqual([1080, frame.height]);
    });
  });

  it('places one placement per photo, in slide order', () => {
    holds(({ photos, layout }) => {
      expect(layout.placements.map((p) => p.photoId)).toEqual(photos.map((p) => p.id));
    });
  });

  it('keeps every photo inside the window, so the border is never covered', () => {
    holds(({ frame, layout }) =>
      layout.placements.every((p) => inside(p.dest, frame.window) && p.dest.width > 0 && p.dest.height > 0),
    );
  });

  it('only reads pixels that exist in the photo', () => {
    holds(({ photos, layout }) => layout.placements.every((p, i) => inside(p.source, wholePhoto(photos[i]!))));
  });

  it('never stretches: source and dest aspect ratios agree up to pixel rounding', () => {
    // Each of the four sides is a whole number within half a pixel of its exact value,
    // so the ratio of the two aspect ratios lies within Π(1 ± 0.5/n); 1/Π(1 - 0.5/n) - 1
    // bounds the deviation in both directions.
    holds(({ layout }) =>
      layout.placements.every(({ source: s, dest: d }) => {
        const deviation = Math.abs((s.width / s.height) * (d.height / d.width) - 1);
        const bound = 1 / [s.width, s.height, d.width, d.height].reduce((acc, n) => acc * (1 - 0.5 / n), 1) - 1;
        return deviation <= bound;
      }),
    );
  });

  it('crops at most maxCrop, and reports the largest crop as trimmed', () => {
    holds(({ frame, photos, layout }) => {
      const losses = layout.placements.flatMap((p, i) => {
        const ph = photos[i]!;
        return isCropped(ph, p.source) ? [1 - Math.min(p.source.width / ph.width, p.source.height / ph.height)] : [];
      });
      expect(losses.every((lost) => lost <= frame.maxCrop)).toBe(true);
      expect(layout.trimmed).toBe(Math.max(0, ...losses));
    });
  });

  it('only refuses crops above maxCrop, and then shows the whole photo', () => {
    holds(({ frame, photos, layout }) =>
      layout.warnings.every((w) => {
        if (w.kind !== 'crop-too-large') return true;
        const i = photos.findIndex((p) => p.id === w.photoId);
        return w.lost > frame.maxCrop && !isCropped(photos[i]!, layout.placements[i]!.source);
      }),
    );
  });

  it('separates stacked photos by exactly one border and fills the window height when both fill their slots', () => {
    holds(({ frame, slide, layout }) => {
      if (slide.kind !== 'pair' || !isLandscape(slide.photos[0]) || layout.warnings.length) return;
      const [top, bottom] = layout.placements.map((p) => p.dest);
      expect(bottom!.y - (top!.y + top!.height)).toBe(frame.border);
      expect(top!.height + frame.border + bottom!.height).toBe(frame.window.height);
    });
  });

  it('separates side-by-side photos by exactly one border, at the same height and row', () => {
    holds(({ frame, slide, layout }) => {
      if (slide.kind !== 'pair' || isLandscape(slide.photos[0])) return;
      const [left, right] = layout.placements.map((p) => p.dest);
      expect(right!.x - (left!.x + left!.width)).toBe(frame.border);
      expect([left!.height, left!.y]).toEqual([right!.height, right!.y]);
    });
  });

  it('warns once per single landscape and once per side-by-side pair', () => {
    holds(({ slide, layout }) => {
      const count = (kind: string) => layout.warnings.filter((w) => w.kind === kind).length;
      const singleLandscape = slide.kind === 'single' && isLandscape(slide.photo);
      const sideBySide = slide.kind === 'pair' && !isLandscape(slide.photos[0]);
      expect([count('single-landscape'), count('side-by-side')]).toEqual([+singleLandscape, +sideBySide]);
    });
  });

  it('generates every branch', () => {
    const runs = fc.sample(runArb, { numRuns: 2000, seed: 8 });
    const kinds = new Set(runs.flatMap((r) => r.layout.warnings.map((w) => w.kind)));
    expect(kinds).toEqual(new Set(['crop-too-large', 'single-landscape', 'side-by-side']));
    expect(runs.some((r) => r.layout.warnings.length === 0 && r.slide.kind === 'pair')).toBe(true);
    expect(runs.some((r) => r.photos.some((p) => p.width === p.height))).toBe(true);
  });
});
