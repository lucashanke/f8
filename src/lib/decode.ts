import { makePhoto } from './layout/layout';
import type { Photo } from './layout/types';
import type { PreviewImage } from './render/preview';
import { encodePreviews, type DecodeRequest, type DecodeResponse, type EncodedPhoto } from './decode-pixels';

/**
 * A preview kept as a small JPEG behind an <img>. iOS may drop the GPU memory
 * of a long-lived ImageBitmap or canvas (under memory pressure, or while the
 * photo picker has Safari in the background), which then draws as nothing; an
 * image element just decodes its bytes again.
 */
export interface StoredPreview extends PreviewImage {
  image: HTMLImageElement;
  release(): void;
}

export interface DecodedPhoto {
  photo: Photo;
  /** Smallest first. */
  previews: StoredPreview[];
}

export type Decoder = (file: File, id: string) => Promise<DecodedPhoto>;

/**
 * One worker for all imports, so the main thread stays free to animate while
 * a 24 MP photo is decoded and shrunk (hundreds of ms each on a phone). If the
 * worker can't start or fails, the work falls back to the main thread.
 */
class DecodeWorker {
  #worker: Worker | null | undefined;
  #next = 0;
  #pending = new Map<number, { resolve: (p: EncodedPhoto) => void; reject: (e: Error) => void }>();

  #spawn(): Worker | null {
    if (this.#worker !== undefined) return this.#worker;
    try {
      const worker = new Worker(new URL('./decode-worker.ts', import.meta.url), { type: 'module', name: 'import' });
      worker.onmessage = ({ data }: MessageEvent<DecodeResponse>) => {
        const job = this.#pending.get(data.id);
        this.#pending.delete(data.id);
        if (data.ok) job?.resolve(data.photo);
        else job?.reject(new Error(data.message));
      };
      worker.onerror = () => this.#fail();
      this.#worker = worker;
    } catch {
      this.#worker = null;
    }
    return this.#worker;
  }

  /** The worker itself broke (not one bad photo): stop using it and redo its jobs here. */
  #fail(): void {
    this.#worker?.terminate();
    this.#worker = null;
    for (const job of this.#pending.values()) job.reject(new WorkerBroken());
    this.#pending.clear();
  }

  async encode(file: Blob): Promise<EncodedPhoto> {
    const worker = this.#spawn();
    if (!worker) return encodePreviews(file);
    const id = this.#next++;
    try {
      return await new Promise<EncodedPhoto>((resolve, reject) => {
        this.#pending.set(id, { resolve, reject });
        worker.postMessage({ id, file } satisfies DecodeRequest);
      });
    } catch (error) {
      if (error instanceof WorkerBroken) return encodePreviews(file);
      throw error;
    }
  }
}

class WorkerBroken extends Error {}

const decodeWorker = new DecodeWorker();

/** Decode a file and keep only small previews; the full-resolution pixels are read again from the file at export time. */
export const decodePhoto: Decoder = async (file, id) => {
  const { width, height, previews } = await decodeWorker.encode(file);
  const photo = makePhoto(id, width, height);
  const stored: StoredPreview[] = [];
  try {
    for (const p of previews) stored.push(await store(p.blob, p.scale));
  } catch (error) {
    for (const s of stored) s.release();
    throw error;
  }
  return { photo, previews: stored };
};

async function store(blob: Blob, scale: number): Promise<StoredPreview> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  return { image, scale, release: () => URL.revokeObjectURL(url) };
}

/** "IMG_1234.JPG" -> "IMG_1234". */
export function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || fileName;
}
