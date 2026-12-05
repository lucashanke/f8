import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_ICC_CHUNK, iccSegments, readJpeg, withIccProfile } from '../../src/lib/export/jpeg';
import { SRGB_ICC } from '../../src/lib/export/srgb-icc';
import golden from '../fixtures/jpeg-golden.json';
import { APP0, DHT, DQT, EXIF, SCAN, SOI, SOS, ascii, fromBase64, jpeg, segment, sof } from './bytes';

const XMP = segment(0xe1, [...ascii('http://ns.adobe.com/xap/1.0/\0'), 9]);
const OLD_ICC = segment(0xe2, [...ascii('ICC_PROFILE\0'), 1, 1, 7, 7, 7]);
const APP13 = segment(0xed, ascii('Photoshop 3.0\0'));
const COMMENT = segment(0xfe, ascii('hello'));

const CAMERA = jpeg(SOI, APP0, EXIF, XMP, OLD_ICC, APP13, COMMENT, DQT, sof(0xc0, 1080, 1440), DHT, SOS, SCAN);

describe('readJpeg', () => {
  it('reads size, markers, profile and EXIF from a synthetic file', () => {
    const info = readJpeg(CAMERA);
    expect(info).toMatchObject({ width: 1080, height: 1440, exif: true });
    expect(info.markers).toEqual([0xe0, 0xe1, 0xe1, 0xe2, 0xed, 0xfe, 0xdb, 0xc0, 0xc4, 0xda]);
    expect(info.icc).toEqual(new Uint8Array([7, 7, 7]));
  });

  it('reads a file Pillow wrote, with EXIF and a profile split over two chunks', () => {
    const info = readJpeg(fromBase64(golden.file));
    expect([info.width, info.height, info.exif]).toEqual([golden.width, golden.height, true]);
    expect(info.markers.filter((m) => m === 0xe2)).toHaveLength(2);
    expect(info.icc).toEqual(fromBase64(golden.icc));
  });

  it('reads the size from progressive and other frame types', () => {
    for (const marker of [0xc1, 0xc2, 0xc3, 0xc9, 0xcf]) {
      expect(readJpeg(jpeg(SOI, DQT, sof(marker, 300, 7), SOS, SCAN))).toMatchObject({ width: 300, height: 7 });
    }
  });

  it('ignores DHT, which shares the SOFn range but is not a frame', () => {
    expect(() => readJpeg(jpeg(SOI, DHT, SOS, SCAN))).toThrow('no frame header');
  });

  it('skips fill bytes before a marker', () => {
    expect(readJpeg(jpeg(SOI, [0xff, 0xff], DQT, sof(0xc0, 5, 6), SOS, SCAN))).toMatchObject({ width: 5, height: 6 });
  });

  it('treats an APP1 without the Exif tag as no EXIF, and APP2 without ICC_PROFILE as no profile', () => {
    const info = readJpeg(jpeg(SOI, XMP, segment(0xe2, ascii('MPF\0')), sof(0xc0, 1, 1), SOS, SCAN));
    expect([info.exif, info.icc]).toEqual([false, null]);
  });

  it('rejects files that are not JPEGs or are cut short', () => {
    expect(() => readJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow('missing SOI');
    expect(() => readJpeg(new Uint8Array())).toThrow('missing SOI');
    expect(() => readJpeg(jpeg(SOI, DQT))).toThrow();
    expect(() => readJpeg(jpeg(SOI, DQT.slice(0, 10)))).toThrow('bad segment length');
    expect(() => readJpeg(jpeg(SOI, [0x00], DQT))).toThrow('expected a marker');
    expect(() => readJpeg(jpeg(SOI, [0xff, 0xdb, 0, 1]))).toThrow('bad segment length');
  });

  it('never throws anything but an Error on random bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 64 }), (tail) => {
        try {
          readJpeg(new Uint8Array([0xff, 0xd8, ...tail]));
        } catch (e) {
          expect(e).toBeInstanceOf(Error);
        }
      }),
    );
  });
});

describe('iccSegments', () => {
  it('wraps a small profile in one APP2 segment', () => {
    const [seg, ...rest] = iccSegments(SRGB_ICC);
    expect(rest).toEqual([]);
    expect([...seg!.subarray(0, 2)]).toEqual([0xff, 0xe2]);
    expect((seg![2]! << 8) | seg![3]!).toBe(seg!.length - 2);
    expect([...seg!.subarray(4, 16)]).toEqual(ascii('ICC_PROFILE\0'));
    expect([seg![16], seg![17]]).toEqual([1, 1]);
    expect(seg!.subarray(18)).toEqual(SRGB_ICC);
  });

  it('splits a large profile into numbered chunks that each fit a segment', () => {
    const icc = Uint8Array.from({ length: MAX_ICC_CHUNK * 2 + 5 }, (_, i) => i % 251);
    const segs = iccSegments(icc);
    expect(segs.map((s) => [s[16], s[17]])).toEqual([[1, 3], [2, 3], [3, 3]]);
    for (const s of segs) expect(s.length - 2).toBeLessThanOrEqual(0xffff);
    expect(segs[0]!.length - 2).toBe(0xffff);
    expect(readJpeg(withIccProfile(CAMERA, icc)).icc).toEqual(icc);
  });

  it('refuses an empty profile or one needing more than 255 chunks', () => {
    expect(() => iccSegments(new Uint8Array())).toThrow(RangeError);
    expect(() => iccSegments(new Uint8Array(MAX_ICC_CHUNK * 255 + 1))).toThrow(RangeError);
    expect(iccSegments(new Uint8Array(MAX_ICC_CHUNK * 255))).toHaveLength(255);
  });
});

describe('withIccProfile', () => {
  it('keeps APP0 first, puts the profile next and drops EXIF, XMP, old profiles, APP13 and comments', () => {
    const out = withIccProfile(CAMERA, SRGB_ICC);
    const info = readJpeg(out);
    expect(info.markers).toEqual([0xe0, 0xe2, 0xdb, 0xc0, 0xc4, 0xda]);
    expect(info.exif).toBe(false);
    expect(info.icc).toEqual(SRGB_ICC);
  });

  it('copies every kept segment and the whole scan byte for byte', () => {
    const out = withIccProfile(CAMERA, SRGB_ICC);
    const expected = jpeg(SOI, APP0, [...iccSegments(SRGB_ICC)[0]!], DQT, sof(0xc0, 1080, 1440), DHT, SOS, SCAN);
    expect(out).toEqual(expected);
  });

  it('puts the profile right after SOI when there is no APP0', () => {
    const out = withIccProfile(jpeg(SOI, EXIF, DQT, sof(0xc0, 2, 2), SOS, SCAN), SRGB_ICC);
    expect(readJpeg(out).markers).toEqual([0xe2, 0xdb, 0xc0, 0xda]);
  });

  it('only treats APP0 as the header when it comes first', () => {
    const out = withIccProfile(jpeg(SOI, DQT, APP0, sof(0xc0, 2, 2), SOS, SCAN), SRGB_ICC);
    expect(readJpeg(out).markers).toEqual([0xe2, 0xdb, 0xe0, 0xc0, 0xda]);
  });

  it('re-tags the Pillow file: GPS and its own profile gone, size and scan intact', () => {
    const input = fromBase64(golden.file);
    const out = withIccProfile(input, SRGB_ICC);
    const info = readJpeg(out);
    expect(info).toMatchObject({ width: golden.width, height: golden.height, exif: false, icc: SRGB_ICC });
    expect(info.markers.filter((m) => m >= 0xe1 && m <= 0xef && m !== 0xe2)).toEqual([]);
    // Our output has no random profile bytes, so its first FF DA is the real scan.
    const scan = out.subarray(out.findIndex((v, i) => v === 0xff && out[i + 1] === 0xda));
    expect(scan.length).toBeGreaterThan(100);
    expect(input.subarray(input.length - scan.length)).toEqual(scan);
  });

  it('is idempotent', () => {
    const once = withIccProfile(CAMERA, SRGB_ICC);
    expect(withIccProfile(once, SRGB_ICC)).toEqual(once);
  });

  it('does not modify its input', () => {
    const copy = new Uint8Array(CAMERA);
    withIccProfile(CAMERA, SRGB_ICC);
    expect(CAMERA).toEqual(copy);
  });
});

describe('SRGB_ICC', () => {
  it('is a valid ICC header for an RGB display profile with the right length', () => {
    const view = new DataView(SRGB_ICC.buffer, SRGB_ICC.byteOffset);
    expect(view.getUint32(0)).toBe(SRGB_ICC.length);
    expect(String.fromCharCode(...SRGB_ICC.subarray(12, 20))).toBe('mntrRGB ');
    expect(String.fromCharCode(...SRGB_ICC.subarray(36, 40))).toBe('acsp');
  });
});
