import { describe, expect, it, vi } from 'vitest';
import { readJpeg, withIccProfile } from '../../src/lib/export/jpeg';
import {
  JPEG_QUALITY,
  MAX_FILE_BYTES,
  checkSlide,
  exportSlides,
  slideFileName,
  type ExportJob,
  type ExportOptions,
  type ExportedSlide,
  type Renderer,
} from '../../src/lib/export/pipeline';
import { SRGB_ICC } from '../../src/lib/export/srgb-icc';
import { makeFrame } from '../../src/lib/layout/frame';
import { layoutSlide } from '../../src/lib/layout/layout';
import type { SlideLayout } from '../../src/lib/layout/types';
import { SHARPEN } from '../../src/lib/settings';
import { landscape, pairOf, portrait, singleOf } from '../factories';
import { EXIF, browserJpeg } from './bytes';

const FRAME = makeFrame({ ratio: '3:4', border: 43 });
const OPTIONS: ExportOptions = { color: '#f6f3ec', sharpen: SHARPEN.standard };

/** The fake renderer's "canvas" is just the job it was made for. */
function fakeRenderer(overrides: Partial<Renderer<ExportJob>> = {}) {
  const log: string[] = [];
  const renderer: Renderer<ExportJob> = {
    render: vi.fn(async (job: ExportJob) => {
      log.push(`render ${job.name}`);
      return job;
    }),
    // Encoders may write metadata of their own: the pipeline must strip it.
    encode: vi.fn(async (job: ExportJob, quality: number) => {
      log.push(`encode ${job.name} ${quality}`);
      return browserJpeg(job.layout.width, job.layout.height, 10, EXIF);
    }),
    release: vi.fn((job: ExportJob) => void log.push(`release ${job.name}`)),
    ...overrides,
  };
  return { renderer, log };
}

const job = (name: string, layout: SlideLayout = layoutSlide(singleOf(portrait(name)), FRAME)): ExportJob => ({
  name,
  layout,
  photos: {},
});

async function collect(gen: AsyncGenerator<ExportedSlide>): Promise<ExportedSlide[]> {
  const out: ExportedSlide[] = [];
  for await (const slide of gen) out.push(slide);
  return out;
}

describe('slideFileName', () => {
  it('numbers from 01 in carousel order', () => {
    expect(slideFileName(0, 'IMG_1234')).toBe('01_IMG_1234.jpg');
    expect(slideFileName(1, 'kiosk')).toBe('02_kiosk.jpg');
    expect(slideFileName(19, 'x')).toBe('20_x.jpg');
  });

  it('replaces characters file systems reject and never leaves the name empty', () => {
    expect(slideFileName(0, 'a/b\\c:d*e?f"g<h>i|j')).toBe('01_a_b_c_d_e_f_g_h_i_j.jpg');
    expect(slideFileName(0, 'tab\there\u0000')).toBe('01_tab_here_.jpg');
    expect(slideFileName(0, '   ')).toBe('01_slide.jpg');
    expect(slideFileName(0, '')).toBe('01_slide.jpg');
    expect(slideFileName(0, 'Café Ünïcode 東京')).toBe('01_Café Ünïcode 東京.jpg');
  });
});

describe('checkSlide', () => {
  const layout = job('a').layout;
  const tagged = (w: number, h: number, padding?: number) => withIccProfile(browserJpeg(w, h, padding), SRGB_ICC);

  it('passes a 1080 px, sRGB-tagged JPEG without EXIF', () => {
    expect(checkSlide(tagged(1080, 1440), layout)).toEqual([]);
  });

  it('reports every broken guarantee', () => {
    expect(checkSlide(tagged(2160, 2880), layout)).toEqual(['is 2160 px wide, not 1080', 'is 2880 px tall, not 1440']);
    expect(checkSlide(browserJpeg(1080, 1440, 10, EXIF), layout)).toEqual(['still has EXIF data', 'is not tagged sRGB']);
    const otherProfile = new Uint8Array(SRGB_ICC);
    otherProfile[100] = otherProfile[100]! ^ 1;
    expect(checkSlide(withIccProfile(browserJpeg(1080, 1440), otherProfile), layout)).toEqual(['is not tagged sRGB']);
    expect(checkSlide(withIccProfile(browserJpeg(1080, 1440), SRGB_ICC.subarray(0, 100)), layout)).toEqual([
      'is not tagged sRGB',
    ]);
  });

  it('flags files over 8 MB, and not one byte under', () => {
    const overhead = tagged(1080, 1440, 0).length;
    expect(checkSlide(tagged(1080, 1440, MAX_FILE_BYTES - overhead), layout)).toEqual([]);
    const big = tagged(1080, 1440, MAX_FILE_BYTES - overhead + 1);
    expect(checkSlide(big, layout)).toEqual([`is ${MAX_FILE_BYTES + 1} bytes, over ${MAX_FILE_BYTES}`]);
  });
});

describe('exportSlides', () => {
  it('renders, encodes at 0.95 and releases each slide in order, one at a time', async () => {
    const { renderer, log } = fakeRenderer();
    const slides = await collect(exportSlides([job('a'), job('b')], OPTIONS, renderer));
    expect(slides.map((s) => s.name)).toEqual(['01_a.jpg', '02_b.jpg']);
    expect(JPEG_QUALITY).toBe(0.95);
    expect(log).toEqual(['render a', 'encode a 0.95', 'release a', 'render b', 'encode b 0.95', 'release b']);
    expect(renderer.render).toHaveBeenCalledWith(expect.objectContaining({ name: 'a' }), OPTIONS);
  });

  it('tags every file sRGB and strips whatever metadata the encoder wrote', async () => {
    const { renderer } = fakeRenderer();
    const [slide] = await collect(exportSlides([job('a')], OPTIONS, renderer));
    const info = readJpeg(slide!.bytes);
    expect(info).toMatchObject({ width: 1080, height: 1440, exif: false, icc: SRGB_ICC });
    expect(info.markers).toEqual([0xe0, 0xe2, 0xdb, 0xc0, 0xda]);
  });

  it('fails, after releasing the canvas, when a slide is over 8 MB', async () => {
    const { renderer, log } = fakeRenderer({
      encode: async (j) => browserJpeg(1080, j.layout.height, MAX_FILE_BYTES),
    });
    await expect(collect(exportSlides([job('a')], OPTIONS, renderer))).rejects.toThrow(
      /^01_a\.jpg is \d+ bytes, over 8000000$/,
    );
    expect(log).toContain('release a');
  });

  it('fails if the encoder produced the wrong size, naming the slide', async () => {
    const { renderer } = fakeRenderer({ encode: async () => browserJpeg(2160, 2880) });
    await expect(collect(exportSlides([job('a')], OPTIONS, renderer))).rejects.toThrow(
      '01_a.jpg is 2160 px wide, not 1080, is 2880 px tall, not 1440',
    );
  });

  it('releases the canvas when encoding throws, and stops there', async () => {
    const { renderer, log } = fakeRenderer({
      encode: async () => {
        throw new Error('encoder crashed');
      },
    });
    await expect(collect(exportSlides([job('a'), job('b')], OPTIONS, renderer))).rejects.toThrow('encoder crashed');
    expect(log).toEqual(['render a', 'release a']);
  });

  it('yields the slides before a failure', async () => {
    const { renderer } = fakeRenderer();
    const render = renderer.render;
    renderer.render = async (j, o) => {
      if (j.name === 'b') throw new Error('unreadable photo');
      return render(j, o);
    };
    const got: string[] = [];
    await expect(
      (async () => {
        for await (const s of exportSlides([job('a'), job('b'), job('c')], OPTIONS, renderer)) got.push(s.name);
      })(),
    ).rejects.toThrow('unreadable photo');
    expect(got).toEqual(['01_a.jpg']);
  });

  it('refuses an empty carousel, more than 20 slides, or slides of different sizes', async () => {
    const { renderer } = fakeRenderer();
    await expect(collect(exportSlides([], OPTIONS, renderer))).rejects.toThrow('Nothing to export');
    const many = Array.from({ length: 21 }, (_, i) => job(`p${i}`));
    await expect(collect(exportSlides(many, OPTIONS, renderer))).rejects.toThrow('at most 20 slides, not 21');
    expect(await collect(exportSlides(many.slice(0, 20), OPTIONS, renderer))).toHaveLength(20);
    const fourFive = layoutSlide(singleOf(portrait('x')), makeFrame({ ratio: '4:5', border: 43 }));
    await expect(collect(exportSlides([job('a'), job('x', fourFive)], OPTIONS, renderer))).rejects.toThrow(
      '1080 px wide and the same height',
    );
    expect(renderer.render).toHaveBeenCalledTimes(20);
  });

  it('refuses a layout that is not 1080 px wide before rendering anything', async () => {
    const { renderer } = fakeRenderer();
    const wide = { ...job('a').layout, width: 1200 };
    await expect(collect(exportSlides([job('a', wide)], OPTIONS, renderer))).rejects.toThrow('1080 px wide');
    expect(renderer.render).not.toHaveBeenCalled();
  });

  it('exports every layout kind at the frame size', async () => {
    const layouts = [
      singleOf(portrait('p')),
      singleOf(landscape('l')),
      pairOf(landscape('a'), landscape('b')),
      pairOf(portrait('c'), portrait('d')),
    ].map((s) => layoutSlide(s, FRAME));
    const { renderer } = fakeRenderer();
    const slides = await collect(exportSlides(layouts.map((l, i) => job(`s${i}`, l)), OPTIONS, renderer));
    for (const s of slides) expect(readJpeg(s.bytes)).toMatchObject({ width: 1080, height: 1440 });
  });
});
