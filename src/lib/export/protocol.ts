import type { ExportJob, ExportOptions, ExportedSlide } from './pipeline';

/** Main thread -> worker: one request per worker. */
export interface ExportRequest {
  jobs: ExportJob[];
  options: ExportOptions;
}

/** Worker -> main thread: a slide per message in carousel order, then done or error. */
export type ExportResponse =
  | { type: 'slide'; slide: ExportedSlide }
  | { type: 'done' }
  | { type: 'error'; message: string };

/** The part of Worker the client uses, so tests can stand in for it. */
export interface WorkerLike {
  onmessage: ((event: MessageEvent<ExportResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: ExportRequest): void;
  terminate(): void;
}

export const spawnExportWorker = (): WorkerLike =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'export' });

/**
 * Run an export in a worker. Resolves with every slide, reports how many are
 * done as each arrives, and always terminates the worker: on success, failure or abort.
 */
export function runExport(
  request: ExportRequest,
  { onProgress, signal }: { onProgress?: (done: number) => void; signal?: AbortSignal } = {},
  worker: WorkerLike = spawnExportWorker(),
): Promise<ExportedSlide[]> {
  return new Promise((resolve, reject) => {
    const slides: ExportedSlide[] = [];
    const finish = (settle: () => void) => {
      worker.onmessage = worker.onerror = null;
      worker.terminate();
      signal?.removeEventListener('abort', onAbort);
      settle();
    };
    const onAbort = () => finish(() => reject(signal!.reason));
    if (signal?.aborted) return onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = ({ data }) => {
      if (data.type === 'slide') {
        slides.push(data.slide);
        onProgress?.(slides.length);
      } else if (data.type === 'done') finish(() => resolve(slides));
      else finish(() => reject(new Error(data.message)));
    };
    worker.onerror = (event) => finish(() => reject(new Error(event.message || 'Export worker failed')));
    worker.postMessage(request);
  });
}
