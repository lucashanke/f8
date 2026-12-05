/**
 * Pillow's GaussianBlur and UnsharpMask, ported exactly (BoxBlur.c and
 * UnsharpMask.c), so a slide sharpens the same as in the original script.
 *
 * The Gaussian is approximated by three passes of an "extended" box blur
 * (Gwosdek et al. 2011): a box of whole pixels plus a fractional weight on
 * one pixel either side, in 8.24 fixed point, rounded to 8 bits every pass.
 *
 *   weights:  fw │ ww  ww  ww │ fw      (2r+1 whole pixels, r = floor(radius))
 *   edges:    pixels past either end repeat the end pixel
 */

export interface UnsharpMask {
  /** Gaussian standard deviation, px. */
  radius: number;
  /** Fraction of the difference added back: 0.65 = Pillow's percent=65. */
  amount: number;
  /** Differences up to this many levels are left alone, so flat areas don't get grainy. */
  threshold: number;
}

const PASSES = 3;
const ONE = 1 << 24;
const HALF = 1 << 23;
const f32 = Math.fround;

/** Pillow's _gaussian_blur_radius: the box radius whose `passes` passes match `sigma`, in C floats. */
export function boxRadius(sigma: number, passes = PASSES): number {
  const sigma2 = f32(f32(f32(sigma) * f32(sigma)) / passes);
  const L = f32(Math.sqrt(12 * sigma2 + 1));
  const l = f32(Math.floor((L - 1) / 2));
  let a = f32(f32(2 * l + 1) * f32(f32(l * f32(l + 1)) - f32(3 * sigma2)));
  a = f32(a / f32(6 * f32(sigma2 - f32(f32(l + 1) * f32(l + 1)))));
  return f32(l + a);
}

/** Fixed-point weights for a box radius, as ImagingHorizontalBoxBlur computes them. */
export function boxWeights(radius: number): { whole: number; ww: number; fw: number } {
  const whole = Math.trunc(radius);
  const ww = Math.trunc(f32(ONE / f32(f32(radius * 2) + 1)));
  const fw = Math.trunc((ONE - (whole * 2 + 1) * ww) / 2);
  return { whole, ww, fw };
}

/**
 * One box pass over `n` samples of channel data starting at `start`, `step`
 * apart, in place. `line` is scratch space of at least n + 2 * (whole + 1):
 * the samples with the end pixels repeated past either end, so the running
 * sum needs no bounds checks.
 */
function boxLine(
  data: Uint8Array,
  start: number,
  step: number,
  n: number,
  { whole, ww, fw }: ReturnType<typeof boxWeights>,
  line: Int32Array,
): void {
  const pad = whole + 1;
  const first = data[start]!;
  const last = data[start + (n - 1) * step]!;
  for (let i = 0; i < pad; i++) {
    line[i] = first;
    line[pad + n + i] = last;
  }
  for (let x = 0; x < n; x++) line[pad + x] = data[start + x * step]!;
  let acc = 0;
  for (let k = -whole; k <= whole; k++) acc += line[pad + k]!;
  for (let x = 0, i = pad; x < n; x++, i++) {
    const far = line[i - whole - 1]! + line[i + whole + 1]!;
    // Below 2^32 since the weights sum to at most 1 << 24, so >>> 24 is the exact rounded division.
    data[start + x * step] = (acc * ww + far * fw + HALF) >>> 24;
    acc += line[i + whole + 1]! - line[i - whole]!;
  }
}

/** dst[x * height + y] = src[y * width + x]. */
function transpose(src: Uint8Array, width: number, height: number, dst: Uint8Array): void {
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) dst[x * height + y] = src[y * width + x]!;
}

/**
 * Blur each RGB channel of RGBA pixels and hand it to `use` as a plane of
 * width x height bytes. One channel at a time, rows then (transposed) columns,
 * so every pass reads memory in order: walking interleaved RGBA by column
 * misses the cache on every sample of a full-size photo.
 */
function blurChannels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  sigma: number,
  use: (channel: number, plane: Uint8Array) => void,
): void {
  const weights = boxWeights(boxRadius(sigma));
  const plane = new Uint8Array(width * height);
  const columns = new Uint8Array(width * height);
  const line = new Int32Array(Math.max(width, height) + 2 * (weights.whole + 1));
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < plane.length; i++) plane[i] = pixels[i * 4 + c]!;
    for (let y = 0; y < height; y++)
      for (let pass = 0; pass < PASSES; pass++) boxLine(plane, y * width, 1, width, weights, line);
    transpose(plane, width, height, columns);
    for (let x = 0; x < width; x++)
      for (let pass = 0; pass < PASSES; pass++) boxLine(columns, x * height, 1, height, weights, line);
    transpose(columns, height, width, plane);
    use(c, plane);
  }
}

/** Pillow's GaussianBlur(sigma) on the RGB channels of RGBA pixels; alpha is copied. */
export function gaussianBlur(pixels: Uint8ClampedArray, width: number, height: number, sigma: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(pixels);
  if (sigma <= 0) return out;
  blurChannels(pixels, width, height, sigma, (c, plane) => {
    for (let i = 0; i < plane.length; i++) out[i * 4 + c] = plane[i]!;
  });
  return out;
}

/** Pillow's UnsharpMask on the RGB channels of RGBA pixels, in place. */
export function unsharpMask(pixels: Uint8ClampedArray, width: number, height: number, mask: UnsharpMask): void {
  if (mask.radius <= 0) return;
  const percent = Math.round(mask.amount * 100);
  const { threshold } = mask;
  // Each channel is blurred from the untouched input before it's sharpened, so in place is safe.
  blurChannels(pixels, width, height, mask.radius, (c, blurred) => {
    for (let i = 0; i < blurred.length; i++) {
      const value = pixels[i * 4 + c]!;
      const diff = value - blurred[i]!;
      // C integer division truncates toward zero (| 0); the clamped array clips to 0..255.
      if (diff > threshold || diff < -threshold) pixels[i * 4 + c] = value + (((diff * percent) / 100) | 0);
    }
  });
}
