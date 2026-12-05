import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { boxRadius, boxWeights, gaussianBlur, unsharpMask } from '../../src/lib/export/sharpen';
import { SHARPEN, type Sharpen } from '../../src/lib/settings';
import golden from '../fixtures/sharpen-golden.json';
import { fromBase64 } from './bytes';


function rgbToRgba(rgb: Uint8Array, alpha = 255): Uint8ClampedArray {
  const out = new Uint8ClampedArray((rgb.length / 3) * 4);
  for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
    out[j] = rgb[i]!;
    out[j + 1] = rgb[i + 1]!;
    out[j + 2] = rgb[i + 2]!;
    out[j + 3] = alpha;
  }
  return out;
}

const rgbaToRgb = (rgba: Uint8ClampedArray) => Uint8Array.from(rgba.filter((_, i) => (i & 3) !== 3));

describe('presets', () => {
  it('match the original script SHARPEN presets exactly', () => {
    for (const [name, params] of Object.entries(golden.presets)) {
      const preset = SHARPEN[name as Sharpen];
      if (params === null) expect(preset).toBeNull();
      else expect([preset!.radius, Math.round(preset!.amount * 100), preset!.threshold]).toEqual(params);
    }
    expect(Object.keys(SHARPEN).sort()).toEqual(Object.keys(golden.presets).sort());
  });
});

describe.each(golden.cases)('Pillow parity on $width x $height', ({ width, height, input, blur, sharpen }) => {
  const pixels = rgbToRgba(fromBase64(input));

  it.each(Object.entries(blur))('GaussianBlur(%s) matches to the pixel', (radius, expected) => {
    expect(rgbaToRgb(gaussianBlur(pixels, width, height, Number(radius)))).toEqual(fromBase64(expected));
  });

  it.each(Object.entries(sharpen))('UnsharpMask %s matches to the pixel', (name, expected) => {
    const copy = new Uint8ClampedArray(pixels);
    unsharpMask(copy, width, height, SHARPEN[name as Sharpen]!);
    expect(rgbaToRgb(copy)).toEqual(fromBase64(expected));
  });
});

describe('boxRadius / boxWeights', () => {
  it('give weights that sum to one in 8.24 fixed point, within rounding', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.05, max: 20, noNaN: true }), (sigma) => {
        const r = boxRadius(sigma);
        expect(r).toBeGreaterThanOrEqual(0);
        const { whole, ww, fw } = boxWeights(r);
        expect(whole).toBe(Math.floor(r));
        expect(fw).toBeGreaterThanOrEqual(0);
        expect(fw).toBeLessThanOrEqual(ww);
        const total = (2 * whole + 1) * ww + 2 * fw;
        expect(total).toBeLessThanOrEqual(1 << 24);
        expect(total).toBeGreaterThan((1 << 24) - 2 * whole - 4);
      }),
    );
  });

  it('three passes reproduce the requested variance', () => {
    for (const sigma of [0.6, 0.8, 1, 2.5, 7]) {
      const r = boxRadius(sigma);
      const l = Math.floor(r);
      const a = r - l;
      // Variance of one extended box (Gwosdek eq. 12), times three passes.
      const box = (l * (l + 1) * (2 * l + 1) / 3 + 2 * a * (l + 1) ** 2) / (2 * l + 1 + 2 * a);
      expect(3 * box).toBeCloseTo(sigma * sigma, 4);
    }
  });
});

describe('gaussianBlur', () => {
  const image = (w: number, h: number) =>
    fc.uint8Array({ minLength: w * h * 4, maxLength: w * h * 4 }).map((a) => new Uint8ClampedArray(a));

  it('leaves the input untouched, keeps alpha, and is the identity for sigma 0', () => {
    fc.assert(
      fc.property(image(5, 4), (pixels) => {
        const before = new Uint8ClampedArray(pixels);
        const out = gaussianBlur(pixels, 5, 4, 1);
        expect(pixels).toEqual(before);
        for (let i = 3; i < out.length; i += 4) expect(out[i]).toBe(pixels[i]);
        expect(gaussianBlur(pixels, 5, 4, 0)).toEqual(pixels);
      }),
    );
  });

  it('keeps a flat image flat and stays within the input range', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 255 }), fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1, max: 9 }), (v, w, h) => {
        const flat = new Uint8ClampedArray(w * h * 4).fill(v);
        expect(gaussianBlur(flat, w, h, 0.8)).toEqual(flat);
      }),
    );
    fc.assert(
      fc.property(image(6, 3), (pixels) => {
        const out = gaussianBlur(pixels, 6, 3, 2.5);
        for (let c = 0; c < 3; c++) {
          const channel = (a: Uint8ClampedArray) => a.filter((_, i) => i % 4 === c);
          expect(Math.min(...channel(out))).toBeGreaterThanOrEqual(Math.min(...channel(pixels)));
          expect(Math.max(...channel(out))).toBeLessThanOrEqual(Math.max(...channel(pixels)));
        }
      }),
    );
  });

  it('treats channels independently', () => {
    const pixels = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i++) pixels[i * 4] = i * 16;
    const out = gaussianBlur(pixels, 4, 4, 1);
    for (let i = 0; i < 16; i++) expect([out[i * 4 + 1], out[i * 4 + 2]]).toEqual([0, 0]);
  });
});

describe('unsharpMask', () => {
  it('leaves differences at or below the threshold alone', () => {
    // A 1-level ripple: every diff from the blur is <= 2.
    const w = 8;
    const pixels = new Uint8ClampedArray(w * 4);
    for (let x = 0; x < w; x++) pixels.set([100 + (x % 2), 50, 200, 255], x * 4);
    const before = new Uint8ClampedArray(pixels);
    unsharpMask(pixels, w, 1, SHARPEN.high!);
    expect(pixels).toEqual(before);
  });

  it('steepens an edge and clips to 0..255', () => {
    const w = 6;
    const pixels = new Uint8ClampedArray(w * 4);
    for (let x = 0; x < w; x++) pixels.set(x < 3 ? [0, 10, 245, 255] : [255, 200, 30, 255], x * 4);
    unsharpMask(pixels, w, 1, SHARPEN.high!);
    expect(pixels[2 * 4]).toBe(0);
    expect(pixels[3 * 4]).toBe(255);
    expect(pixels[2 * 4 + 1]).toBeLessThan(10);
    expect(pixels[3 * 4 + 1]).toBeGreaterThan(200);
    expect(pixels[2 * 4 + 2]).toBe(255);
  });

  it('never changes alpha', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 48, maxLength: 48 }), (bytes) => {
        const pixels = new Uint8ClampedArray(bytes);
        unsharpMask(pixels, 4, 3, SHARPEN.standard!);
        for (let i = 3; i < 48; i += 4) expect(pixels[i]).toBe(bytes[i]);
      }),
    );
  });
});
