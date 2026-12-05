/** Builders for JPEG byte streams, shared by the export tests. */

export const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** A marker segment with its length field filled in. */
export function segment(marker: number, payload: number[]): number[] {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
}

export const SOI = [0xff, 0xd8];
export const APP0 = segment(0xe0, [...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
export const EXIF = segment(0xe1, [...ascii('Exif\0\0'), 1, 2, 3, 4]);
export const DQT = segment(0xdb, [0, ...Array<number>(64).fill(1)]);
export const DHT = segment(0xc4, [0, ...Array<number>(16).fill(0)]);
export const SOS = segment(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);
/** Scan data with what a marker parser could trip on: stuffed FF00, a restart marker, a fake APP1. */
export const SCAN = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0x00, 0xff, 0xe1, 0x00, 0x02, 0xff, 0xd9];

export const sof = (marker: number, width: number, height: number) =>
  segment(marker, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);

export const jpeg = (...parts: number[][]) => new Uint8Array(parts.flat());

/** A JPEG as a browser encoder writes it (JFIF, a frame, `padding` bytes of scan), plus any `extra` segments. */
export const browserJpeg = (width: number, height: number, padding = 10, ...extra: number[][]) =>
  jpeg(SOI, APP0, ...extra, DQT, sof(0xc0, width, height), SOS, new Array<number>(padding).fill(0x55), [0xff, 0xd9]);
