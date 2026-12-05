/**
 * Just enough JPEG structure to tag canvas output as sRGB. Canvas encoders
 * write no colour profile, and Instagram (like most apps) treats untagged
 * files as sRGB anyway, but tagging makes it explicit, as the original script did.
 *
 *   FFD8 SOI │ FFE0 APP0 JFIF │ FFE2 APP2 ICC_PROFILE (inserted) │ DQT SOF DHT … │ FFDA SOS + scan data … FFD9
 *
 * Everything from SOS on is copied untouched. Other APPn and COM segments are
 * dropped, so no EXIF, GPS or stray profile can survive.
 */

const SOI = 0xd8;
const SOS = 0xda;
const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP15 = 0xef;
const COM = 0xfe;
const ICC_TAG = 'ICC_PROFILE\0';
/** Segment length field (2) + tag (12) + chunk number (1) + chunk count (1). */
const ICC_HEADER = 2 + ICC_TAG.length + 2;
const MAX_SEGMENT = 0xffff;
export const MAX_ICC_CHUNK = MAX_SEGMENT - ICC_HEADER;

/** Start-of-frame markers that carry the image size (not DHT, JPG or DAC). */
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

interface Segment {
  marker: number;
  /** Offset of the 0xFF that starts the marker. */
  start: number;
  /** Offset just past the segment. */
  end: number;
  /** Offset of the payload, after the length field. */
  payload: number;
}

const startsWith = (bytes: Uint8Array, at: number, text: string) =>
  [...text].every((ch, i) => bytes[at + i] === ch.charCodeAt(0));

/** The segments before the scan, ending with SOS itself. Throws on anything that isn't a JPEG. */
function segments(bytes: Uint8Array): Segment[] {
  if (bytes[0] !== 0xff || bytes[1] !== SOI) throw new Error('Not a JPEG: missing SOI');
  const found: Segment[] = [];
  let pos = 2;
  for (;;) {
    if (bytes[pos] !== 0xff) throw new Error(`Corrupt JPEG: expected a marker at byte ${pos}`);
    const start = pos;
    while (bytes[pos + 1] === 0xff) pos++; // fill bytes
    const marker = bytes[pos + 1];
    if (marker === undefined || pos + 3 >= bytes.length) throw new Error('Corrupt JPEG: ends before the image data');
    const length = (bytes[pos + 2]! << 8) | bytes[pos + 3]!;
    const end = pos + 2 + length;
    if (length < 2 || end > bytes.length) throw new Error(`Corrupt JPEG: bad segment length at byte ${pos}`);
    found.push({ marker, start, end, payload: pos + 4 });
    if (marker === SOS) return found;
    pos = end;
  }
}

/** APP2 segments carrying `icc`, split into numbered chunks as the ICC spec requires. */
export function iccSegments(icc: Uint8Array): Uint8Array[] {
  const count = Math.ceil(icc.length / MAX_ICC_CHUNK);
  if (count === 0 || count > 255) throw new RangeError(`ICC profile of ${icc.length} bytes can't be embedded`);
  return Array.from({ length: count }, (_, i) => {
    const chunk = icc.subarray(i * MAX_ICC_CHUNK, (i + 1) * MAX_ICC_CHUNK);
    const length = ICC_HEADER + chunk.length;
    const segment = new Uint8Array(2 + length);
    segment.set([0xff, APP2, length >> 8, length & 0xff]);
    segment.set([...ICC_TAG].map((c) => c.charCodeAt(0)), 4);
    segment.set([i + 1, count], 4 + ICC_TAG.length);
    segment.set(chunk, 2 + ICC_HEADER);
    return segment;
  });
}

const isDropped = (marker: number) => (marker >= APP1 && marker <= APP15) || marker === COM;

/** `jpeg` with only `icc` as metadata: APP0 kept first, the profile after it, other APPn and COM removed. */
export function withIccProfile(jpeg: Uint8Array, icc: Uint8Array): Uint8Array<ArrayBuffer> {
  const segs = segments(jpeg);
  const kept = segs.filter((s) => !isDropped(s.marker));
  const head = kept[0]?.marker === APP0 ? [kept.shift()!] : [];
  const parts: Uint8Array[] = [
    jpeg.subarray(0, 2),
    ...head.map((s) => jpeg.subarray(s.start, s.end)),
    ...iccSegments(icc),
    ...kept.slice(0, -1).map((s) => jpeg.subarray(s.start, s.end)),
    jpeg.subarray(segs.at(-1)!.start),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export interface JpegInfo {
  width: number;
  height: number;
  /** Markers before the scan, in order, SOS last. */
  markers: number[];
  /** The embedded ICC profile, reassembled from its chunks, or null. */
  icc: Uint8Array | null;
  exif: boolean;
}

/** Read the size and metadata of a JPEG without decoding it. */
export function readJpeg(bytes: Uint8Array): JpegInfo {
  const segs = segments(bytes);
  const sof = segs.find((s) => SOF.has(s.marker));
  if (!sof) throw new Error('Corrupt JPEG: no frame header');
  const chunks = segs
    .filter((s) => s.marker === APP2 && startsWith(bytes, s.payload, ICC_TAG))
    .map((s) => ({ index: bytes[s.payload + ICC_TAG.length]!, data: bytes.subarray(s.payload + ICC_TAG.length + 2, s.end) }))
    .sort((a, b) => a.index - b.index);
  const icc = chunks.length ? new Uint8Array(chunks.flatMap((c) => [...c.data])) : null;
  return {
    height: (bytes[sof.payload + 1]! << 8) | bytes[sof.payload + 2]!,
    width: (bytes[sof.payload + 3]! << 8) | bytes[sof.payload + 4]!,
    markers: segs.map((s) => s.marker),
    icc,
    exif: segs.some((s) => s.marker === APP1 && startsWith(bytes, s.payload, 'Exif\0')),
  };
}
