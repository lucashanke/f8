import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { swap, unpair } from '../src/lib/carousel';
import { arrivesByAir, flyPhotos, movesBetween, slideCanvas, pose, sameShot, shotOf, type Shot, type Sighting } from '../src/lib/flight';
import { makeFrame } from '../src/lib/layout/frame';
import { layoutSlide, slidePhotos } from '../src/lib/layout/layout';
import type { Placement } from '../src/lib/layout/types';
import { DEFAULT_SETTINGS } from '../src/lib/settings';
import { landscape as L, portrait as P, pairOf, singleOf } from './factories';

const frame = makeFrame({ ratio: DEFAULT_SETTINGS.ratio, border: DEFAULT_SETTINGS.border });

/** A slide drawn 360 px wide, 20 px in from the left and 100 px down. */
const box = { left: 20, top: 100, width: 360 };
const toScreen = box.width / frame.width;

function shot(x: number, y: number, width: number, crop = { top: 0, right: 0, bottom: 0, left: 0 }): Shot {
  return { x, y, width, height: width, crop };
}

/** Where `shot` actually shows on screen: the whole photo's box less its crop. */
function visible(s: Shot) {
  return {
    left: s.x + s.crop.left * s.width,
    top: s.y + s.crop.top * s.height,
    right: s.x + s.width - s.crop.right * s.width,
    bottom: s.y + s.height - s.crop.bottom * s.height,
  };
}

/** Where the slide draws `placement` on screen. */
function drawn({ dest }: Placement) {
  return {
    left: box.left + dest.x * toScreen,
    top: box.top + dest.y * toScreen,
    right: box.left + (dest.x + dest.width) * toScreen,
    bottom: box.top + (dest.y + dest.height) * toScreen,
  };
}

/** Every key of `actual` within `within` (px, or fraction) of `expected`'s. */
function expectClose(actual: Record<string, number>, expected: Record<string, number>, within = 1e-6) {
  for (const key of Object.keys(actual)) expect(Math.abs(actual[key]! - expected[key]!), key).toBeLessThanOrEqual(within);
}

/** Layouts round to whole slide pixels, a hair off the photo's own proportions: well under a screen pixel. */
const ROUNDING = 0.25;

const photoArb = fc.record({ width: fc.integer({ min: 200, max: 9000 }), height: fc.integer({ min: 200, max: 9000 }) });

describe('shotOf', () => {
  const slides = [
    { name: 'a single portrait', slide: singleOf(P('a')) },
    { name: 'a single landscape', slide: singleOf(L('a')) },
    { name: 'a pair of landscapes', slide: pairOf(L('a'), L('b')) },
    { name: 'a pair of portraits', slide: pairOf(P('a'), P('b')) },
    { name: 'a top-anchored pair', slide: pairOf(L('a', 'top'), L('b', 'bottom')) },
  ];

  it.each(slides)('shows exactly what the slide draws, for $name', ({ slide }) => {
    const layout = layoutSlide(slide, frame);
    for (const placement of layout.placements) {
      const photo = slidePhotos(slide).find((p) => p.id === placement.photoId)!;
      expectClose(visible(shotOf(placement, photo, box, layout.width)), drawn(placement), ROUNDING);
    }
  });

  it('shows exactly the placement for any photo and crop', () => {
    fc.assert(
      fc.property(
        photoArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0.05, max: 1, noNaN: true }),
        fc.double({ min: 0.1, max: 3, noNaN: true }),
        ({ width, height }, fx, fy, size, zoom) => {
          const source = { width: width * size, height: height * size, x: 0, y: 0 };
          source.x = (width - source.width) * fx;
          source.y = (height - source.height) * fy;
          const dest = { x: 40, y: 60, width: source.width * zoom, height: source.height * zoom };
          const placement = { photoId: 'p', source, dest };
          const s = shotOf(placement, { width, height }, box, frame.width);
          expectClose(visible(s), drawn(placement), 1e-6 * Math.max(width, height));
          for (const side of ['top', 'right', 'bottom', 'left'] as const) {
            expect(s.crop[side]).toBeGreaterThanOrEqual(-1e-9);
            expect(s.crop[side]).toBeLessThan(1);
          }
        },
      ),
    );
  });

  it('keeps the photo in proportion, so the copy never stretches', () => {
    const photo = L('a');
    const [placement] = layoutSlide(pairOf(photo, L('b')), frame).placements;
    const s = shotOf(placement!, photo, box, frame.width);
    expect(s.width / s.height).toBeCloseTo(photo.width / photo.height, 12);
  });

  it('crops nothing from an uncropped photo', () => {
    const placement = { photoId: 'p', source: { x: 0, y: 0, width: 400, height: 300 }, dest: { x: 10, y: 20, width: 800, height: 600 } };
    expect(shotOf(placement, { width: 400, height: 300 }, box, frame.width).crop).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });
});

describe('pose', () => {
  it('leaves a copy at its base where it is', () => {
    const base = shot(10, 20, 300, { top: 0.25, right: 0, bottom: 0.25, left: 0 });
    expect(pose(base, base)).toEqual({ transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(25% 0% 25% 0%)' });
  });

  it('moves and scales from the base to the shot, with the shot’s crop', () => {
    const base = shot(10, 20, 300);
    const to = shot(40, -30, 600, { top: 0.1, right: 0.2, bottom: 0.3, left: 0.4 });
    const { transform, clipPath } = pose(base, to);
    expect(transform).toBe('translate(30px, -50px) scale(2)');
    expect(clipPath).toBe(`inset(${0.1 * 100}% ${0.2 * 100}% ${0.3 * 100}% ${0.4 * 100}%)`);
  });

  it('never touches anything but transform and clip-path, both composited', () => {
    expect(Object.keys(pose(shot(0, 0, 10), shot(5, 5, 20)))).toEqual(['transform', 'clipPath']);
  });

  /** A copy laid out at `base` and posed as `to`: where it lands, by the CSS transform's maths. */
  function landed(base: Shot, to: Shot) {
    const [, dx, dy, k] = /translate\((.+)px, (.+)px\) scale\((.+)\)/.exec(pose(base, to).transform)!.map(Number);
    return { x: base.x + dx!, y: base.y + dy!, width: base.width * k! };
  }

  it('lands the copy exactly on the shot, from any base', () => {
    const shotArb = fc.record({
      x: fc.double({ min: -2000, max: 2000, noNaN: true }),
      y: fc.double({ min: -2000, max: 2000, noNaN: true }),
      width: fc.double({ min: 1, max: 4000, noNaN: true }),
    });
    fc.assert(
      fc.property(shotArb, shotArb, (a, b) => {
        expectClose(landed(shot(a.x, a.y, a.width), shot(b.x, b.y, b.width)), b, 1e-6);
      }),
    );
  });

  it('swaps a pair’s photos onto each other’s places', () => {
    const [a, b] = [L('a'), L('b')];
    const before = pairOf(a, b);
    const after = swap([before], 0)[0]!;
    const shots = (slide: typeof before) =>
      new Map(layoutSlide(slide, frame).placements.map((p) => [p.photoId, shotOf(p, p.photoId === 'a' ? a : b, box, frame.width)]));
    const [was, now] = [shots(before), shots(after)];
    expectClose(visible(now.get('a')!), visible(was.get('b')!), ROUNDING);
    expectClose(visible(now.get('b')!), visible(was.get('a')!), ROUNDING);
    const { x, y, width } = now.get('a')!;
    expectClose(landed(was.get('a')!, now.get('a')!), { x, y, width }, 1e-9);
  });
});

describe('sameShot', () => {
  const at = shot(10, 20, 300, { top: 0.1, right: 0, bottom: 0.1, left: 0 });

  it('is the same within half a pixel', () => {
    expect(sameShot(at, { ...at, x: at.x + 0.49, y: at.y - 0.49, width: at.width + 0.49 })).toBe(true);
  });

  it.each([
    ['x', { x: 10.5 }],
    ['y', { y: 19.5 }],
    ['width', { width: 300.5 }],
  ])('differs once %s is half a pixel off', (_, patch) => {
    expect(sameShot(at, { ...at, ...patch })).toBe(false);
  });

  it.each(['top', 'right', 'bottom', 'left'] as const)('differs once the %s crop changes', (side) => {
    expect(sameShot(at, { ...at, crop: { ...at.crop, [side]: at.crop[side] + 0.01 } })).toBe(false);
  });
});

describe('movesBetween', () => {
  const sighting = (canvas: string, x: number): Sighting<string> => ({ canvas, shot: shot(x, 0, 100) });

  it('flies a photo drawn somewhere else after the change', () => {
    const before = new Map([['a', sighting('pair', 0)]]);
    const after = new Map([['a', sighting('single', 200)]]);
    expect(movesBetween(before, after)).toEqual([{ photoId: 'a', from: before.get('a'), to: after.get('a') }]);
  });

  it('leaves a photo that stayed put, even on a new canvas', () => {
    expect(movesBetween(new Map([['a', sighting('old', 0)]]), new Map([['a', sighting('new', 0)]]))).toEqual([]);
  });

  it('leaves a photo that was off screen before (nothing to fly from)', () => {
    expect(movesBetween(new Map(), new Map([['a', sighting('x', 0)]]))).toEqual([]);
  });

  it('leaves a photo that is off screen after (nothing to land on)', () => {
    expect(movesBetween(new Map([['a', sighting('x', 0)]]), new Map())).toEqual([]);
  });

  it('flies every photo that moved, and only those', () => {
    const before = new Map([
      ['a', sighting('1', 0)],
      ['b', sighting('1', 100)],
      ['c', sighting('2', 300)],
    ]);
    const after = new Map([
      ['a', sighting('1', 100)],
      ['b', sighting('1', 0)],
      ['c', sighting('2', 300)],
    ]);
    expect(movesBetween(before, after).map((m) => m.photoId)).toEqual(['a', 'b']);
  });
});

describe('arrivesByAir', () => {
  /** A canvas on screen drawing `slide`, that never moves, so no flight needs a DOM. */
  function onScreen(slide: ReturnType<typeof pairOf>) {
    const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 360 }) } as unknown as HTMLCanvasElement;
    return slideCanvas(() => layoutSlide(slide, frame))(canvas) as () => void;
  }

  it('is true, during the change, for a row whose photo was on screen', () => {
    const pair = pairOf(L('a'), L('b'));
    const forget = onScreen(pair);
    const seen: boolean[] = [];
    const library = { slides: [pair], previewsOf: () => [] };
    flyPhotos(library, () => {
      seen.push(...unpair([pair], 0).map(arrivesByAir), arrivesByAir(singleOf(P('elsewhere'))));
    });
    forget();
    expect(seen).toEqual([true, true, false]);
    expect(arrivesByAir(singleOf(L('a')))).toBe(false);
  });

  it('is false again even when the change throws', () => {
    const pair = pairOf(L('a'), L('b'));
    const forget = onScreen(pair);
    expect(() =>
      flyPhotos({ slides: [pair], previewsOf: () => [] }, () => {
        throw new Error('nope');
      }),
    ).toThrow('nope');
    forget();
    expect(arrivesByAir(pair)).toBe(false);
  });

  it('forgets a canvas once it leaves the page', () => {
    const pair = pairOf(L('a'), L('b'));
    onScreen(pair)();
    let seen = true;
    flyPhotos({ slides: [pair], previewsOf: () => [] }, () => (seen = arrivesByAir(pair)));
    expect(seen).toBe(false);
  });

  it('is false outside a flight, so rows added any other way still scale in', () => {
    for (const slide of [singleOf(P('a')), pairOf(L('a'), L('b')), ...unpair([pairOf(L('c'), L('d'))], 0)]) {
      expect(arrivesByAir(slide)).toBe(false);
    }
  });
});
