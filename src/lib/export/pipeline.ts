import { MAX_SLIDES } from '../carousel';
import { slideNumber } from '../describe';
import { CANVAS_WIDTH } from '../layout/frame';
import type { SlideLayout } from '../layout/types';
import { readJpeg, withIccProfile } from './jpeg';
import type { UnsharpMask } from './sharpen';
import { SRGB_ICC } from './srgb-icc';

/** As the original script. A 1080 px slide comes out around 0.5 to 1.5 MB. */
export const JPEG_QUALITY = 0.95;
/** Instagram's documented per-photo limit. */
export const MAX_FILE_BYTES = 8_000_000;

export interface ExportPhoto {
  file: Blob;
  /** Size after EXIF rotation, as the layout used it. */
  width: number;
  height: number;
}

export interface ExportJob {
  /** First photo's name, without extension. */
  name: string;
  layout: SlideLayout;
  photos: Record<string, ExportPhoto>;
}

export interface ExportOptions {
  color: string;
  sharpen: UnsharpMask | null;
}

export interface ExportedSlide {
  name: string;
  bytes: Uint8Array<ArrayBuffer>;
}

/** The canvas side of an export, kept apart so the rest runs without a browser. */
export interface Renderer<Canvas> {
  render(job: ExportJob, options: ExportOptions): Promise<Canvas>;
  /** A plain JPEG of the canvas, as the browser encodes it. */
  encode(canvas: Canvas, quality: number): Promise<Uint8Array<ArrayBuffer>>;
  release(canvas: Canvas): void;
}

/** "IMG_1234" as slide 2 -> "02_IMG_1234.jpg"; characters no file system accepts become "_". */
export function slideFileName(index: number, name: string): string {
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'slide';
  return `${slideNumber(index)}_${safe}.jpg`;
}

const sameBytes = (a: Uint8Array | null, b: Uint8Array) => a?.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Everything Instagram needs from a finished file; an empty list means it's
 * fine. Checked on every export, as the plan promises, not just in tests: the
 * browser's encoder is outside our control.
 */
export function checkSlide(bytes: Uint8Array, layout: SlideLayout): string[] {
  const problems: string[] = [];
  const info = readJpeg(bytes);
  if (info.width !== layout.width) problems.push(`is ${info.width} px wide, not ${layout.width}`);
  if (info.height !== layout.height) problems.push(`is ${info.height} px tall, not ${layout.height}`);
  if (bytes.length > MAX_FILE_BYTES) problems.push(`is ${bytes.length} bytes, over ${MAX_FILE_BYTES}`);
  if (info.exif) problems.push('still has EXIF data');
  if (!sameBytes(info.icc, SRGB_ICC)) problems.push('is not tagged sRGB');
  return problems;
}

/**
 * Render, encode and check each slide in carousel order, one at a time so only
 * one full-size photo is in memory. Throws rather than hand Instagram a file
 * that breaks a guarantee.
 */
export async function* exportSlides<Canvas>(
  jobs: readonly ExportJob[],
  options: ExportOptions,
  renderer: Renderer<Canvas>,
): AsyncGenerator<ExportedSlide> {
  if (jobs.length === 0) throw new Error('Nothing to export');
  if (jobs.length > MAX_SLIDES) throw new Error(`Instagram takes at most ${MAX_SLIDES} slides, not ${jobs.length}`);
  const height = jobs[0]!.layout.height;
  if (jobs.some((j) => j.layout.width !== CANVAS_WIDTH || j.layout.height !== height))
    throw new Error(`Every slide must be ${CANVAS_WIDTH} px wide and the same height`);

  for (const [index, job] of jobs.entries()) {
    const name = slideFileName(index, job.name);
    const canvas = await renderer.render(job, options);
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = withIccProfile(await renderer.encode(canvas, JPEG_QUALITY), SRGB_ICC);
    } finally {
      renderer.release(canvas);
    }
    const problems = checkSlide(bytes, job.layout);
    if (problems.length) throw new Error(`${name} ${problems.join(', ')}`);
    yield { name, bytes };
  }
}
