import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SlideLayout } from '../src/lib/layout/types';
import { drawSlide, pickPreview, type PreviewImage } from '../src/lib/render/preview';

const preview = (scale: number): PreviewImage => ({ image: { scale } as unknown as CanvasImageSource, scale });
const SMALL = preview(0.1);
const LARGE = preview(0.4);

describe('pickPreview', () => {
  it('returns undefined when there are no previews', () => {
    expect(pickPreview([], 0.5)).toBeUndefined();
  });

  it('picks the smallest preview that is sharp enough', () => {
    expect(pickPreview([SMALL, LARGE], 0.05)).toBe(SMALL);
    expect(pickPreview([SMALL, LARGE], 0.1)).toBe(SMALL);
    expect(pickPreview([SMALL, LARGE], 0.11)).toBe(LARGE);
    expect(pickPreview([SMALL, LARGE], 0.4)).toBe(LARGE);
  });

  it('falls back to the largest when none is sharp enough', () => {
    expect(pickPreview([SMALL, LARGE], 0.9)).toBe(LARGE);
    expect(pickPreview([SMALL], 0.9)).toBe(SMALL);
  });

  it('always returns the first preview meeting the need, or the last one', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.double({ min: 0.001, max: 1, noNaN: true }), { minLength: 1, maxLength: 5 }),
        fc.double({ min: 0, max: 2, noNaN: true }),
        (scales, needed) => {
          const previews = scales.sort((a, b) => a - b).map(preview);
          const picked = pickPreview(previews, needed)!;
          const sharpEnough = previews.filter((p) => p.scale >= needed);
          expect(picked).toBe(sharpEnough[0] ?? previews.at(-1));
        },
      ),
    );
  });
});

describe('drawSlide', () => {
  function fakeContext(width: number, height: number) {
    const calls: unknown[][] = [];
    const ctx = {
      canvas: { width, height },
      fillStyle: '',
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
      fillRect: (...args: unknown[]) => calls.push(['fillRect', ctx.fillStyle, ...args]),
      drawImage: (...args: unknown[]) => calls.push(['drawImage', ...args]),
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
  }

  const layout: SlideLayout = {
    width: 1080,
    height: 1440,
    placements: [
      { photoId: 'a', source: { x: 100, y: 200, width: 2000, height: 2000 }, dest: { x: 40, y: 40, width: 1000, height: 1000 } },
      { photoId: 'missing', source: { x: 0, y: 0, width: 10, height: 10 }, dest: { x: 0, y: 0, width: 10, height: 10 } },
    ],
    warnings: [],
    trimmed: 0,
  };

  it('fills the background, then maps each source onto the chosen preview and scales the destination', () => {
    const { ctx, calls } = fakeContext(540, 720);
    const previews = { a: [SMALL, LARGE] } as Record<string, PreviewImage[]>;
    drawSlide(ctx, layout, (id) => previews[id] ?? [], '#f6f3ec', 0.5);

    expect(ctx.imageSmoothingQuality).toBe('high');
    // Needed scale: 1000 * 0.5 / 2000 = 0.25, so the 0.4 preview is used.
    expect(calls).toEqual([
      ['fillRect', '#f6f3ec', 0, 0, 540, 720],
      ['drawImage', LARGE.image, 40, 80, 800, 800, 20, 20, 500, 500],
    ]);
  });

  it('uses the small preview for thumbnails', () => {
    const { ctx, calls } = fakeContext(54, 72);
    drawSlide(ctx, layout, (id) => (id === 'a' ? [SMALL, LARGE] : []), '#000000', 0.05);
    expect(calls[1]?.[1]).toBe(SMALL.image);
  });
});
