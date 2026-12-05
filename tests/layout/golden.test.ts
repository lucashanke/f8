import { describe, expect, it } from 'vitest';
import { borderFromMargin, makeFrame, type Ratio } from '../../src/lib/layout/frame';
import { layoutSlide, slidePhotos } from '../../src/lib/layout/layout';
import type { Slide, SlideLayout } from '../../src/lib/layout/types';
import goldenJson from '../fixtures/layout-golden.json?raw';

// Generated from the original Python script (no longer in the repo); a frozen fixture.
interface GoldenCase {
  /** The original script's arguments: margin is a fraction of the width. */
  frame: { ratio: Ratio; margin: number; maxCrop: number };
  slide: Slide;
  expected: SlideLayout;
}

const cases: GoldenCase[] = JSON.parse(goldenJson);

function label({ frame, slide }: GoldenCase): string {
  const photos = slidePhotos(slide).map((p) => `${p.width}x${p.height}/${p.anchor}`);
  return `${frame.ratio} margin ${frame.margin} maxCrop ${frame.maxCrop}: ${photos.join(' + ')}`;
}

describe('layout matches the original script exactly', () => {
  it('covers every layout and warning kind', () => {
    expect(cases.length).toBeGreaterThan(1500);
    const kinds = new Set(cases.flatMap((c) => c.expected.warnings.map((w) => w.kind)));
    expect(kinds).toEqual(new Set(['crop-too-large', 'side-by-side', 'single-landscape']));
    expect(cases.some((c) => c.slide.kind === 'pair' && c.expected.warnings.length === 0)).toBe(true);
  });

  it.each(cases.map((c) => [label(c), c] as const))('%s', (_, c) => {
    const { ratio, margin, maxCrop } = c.frame;
    const frame = makeFrame({ ratio, border: borderFromMargin(margin), maxCrop });
    expect(layoutSlide(c.slide, frame)).toEqual(c.expected);
  });
});
