import { unzipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canShareFiles, downloadBlob, shareFiles, toFiles, zipSlides } from '../../src/lib/export/share';

const slides = [
  { name: '01_a.jpg', bytes: new Uint8Array([1, 2]) },
  { name: '02_b.jpg', bytes: new Uint8Array([3]) },
];

describe('toFiles', () => {
  it('makes JPEG files with the slide names, in order, holding the exact bytes', async () => {
    const files = toFiles(slides);
    expect(files.map((f) => [f.name, f.type, f.size])).toEqual([
      ['01_a.jpg', 'image/jpeg', 2],
      ['02_b.jpg', 'image/jpeg', 1],
    ]);
    expect(new Uint8Array(await files[0]!.arrayBuffer())).toEqual(slides[0]!.bytes);
  });
});

describe('zipSlides', () => {
  it('round-trips every file, in order, stored uncompressed, as a zip blob', async () => {
    const big = { name: '03_c.jpg', bytes: new Uint8Array(5000).fill(7) };
    const zip = zipSlides([...slides, big]);
    expect(zip.type).toBe('application/zip');
    const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(Object.keys(files)).toEqual(['01_a.jpg', '02_b.jpg', '03_c.jpg']);
    expect(files['01_a.jpg']).toEqual(slides[0]!.bytes);
    expect(files['03_c.jpg']).toEqual(big.bytes);
    // Stored: at least as big as its contents, even for data that compresses well.
    expect(zip.size).toBeGreaterThan(5003);
  });
});

describe('canShareFiles', () => {
  const files = toFiles(slides);

  it('is true only when both share and canShare exist and canShare accepts the files', () => {
    const canShare = vi.fn(() => true);
    expect(canShareFiles(files, { share: vi.fn(), canShare })).toBe(true);
    expect(canShare).toHaveBeenCalledWith({ files });
    expect(canShareFiles(files, { share: vi.fn(), canShare: () => false })).toBe(false);
    expect(canShareFiles(files, { share: vi.fn() })).toBe(false);
    expect(canShareFiles(files, { canShare: () => true })).toBe(false);
    expect(canShareFiles(files, {})).toBe(false);
  });

  it('is false when canShare throws (some browsers do on unsupported types)', () => {
    expect(
      canShareFiles(files, {
        share: vi.fn(),
        canShare: () => {
          throw new TypeError('nope');
        },
      }),
    ).toBe(false);
  });
});

describe('shareFiles', () => {
  const files = toFiles(slides);

  it('shares all files in one call', async () => {
    const share = vi.fn(async () => {});
    await expect(shareFiles(files, { share })).resolves.toBe('shared');
    expect(share).toHaveBeenCalledExactlyOnceWith({ files });
  });

  it('treats closing the share sheet as a cancel, not an error', async () => {
    const share = vi.fn(async () => {
      throw new DOMException('Share canceled', 'AbortError');
    });
    await expect(shareFiles(files, { share })).resolves.toBe('cancelled');
  });

  it('passes real failures on', async () => {
    const denied = new DOMException('No gesture', 'NotAllowedError');
    await expect(shareFiles(files, { share: async () => Promise.reject(denied) })).rejects.toBe(denied);
    const odd = new Error('AbortError lookalike');
    odd.name = 'AbortError';
    await expect(shareFiles(files, { share: async () => Promise.reject(odd) })).rejects.toBe(odd);
  });
});

describe('downloadBlob', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('clicks a download link for the blob and revokes its URL a minute later', () => {
    vi.useFakeTimers();
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const link = { href: '', download: '', click: vi.fn() };
    const doc = { createElement: vi.fn(() => link) } as unknown as Document;
    const blob = new Blob(['zip']);

    downloadBlob(blob, 'carousel.zip', doc);
    expect(create).toHaveBeenCalledWith(blob);
    expect(doc.createElement).toHaveBeenCalledWith('a');
    expect(link).toMatchObject({ href: 'blob:x', download: 'carousel.zip' });
    expect(link.click).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(59_999);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });
});
