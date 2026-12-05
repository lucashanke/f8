import { errorMessage } from '../describe';
import type { ExportedSlide } from './pipeline';
import { runExport, type ExportRequest } from './protocol';
import { canShareFiles, toFiles } from './share';

export type ExportStatus =
  | { kind: 'idle' }
  | { kind: 'exporting'; done: number; total: number }
  | { kind: 'ready'; slides: ExportedSlide[]; shareable: boolean }
  | { kind: 'failed'; message: string };

/**
 * One export at a time:
 *
 *   idle ──start──▶ exporting ──▶ ready | failed
 *     ▲                 │
 *     └─────cancel──────┘   (from any state; a cancelled run's result is ignored)
 */
export class Exporter {
  status = $state.raw<ExportStatus>({ kind: 'idle' });
  #controller: AbortController | undefined;
  #run: typeof runExport;
  #canShare: (files: File[]) => boolean;

  constructor(run: typeof runExport = runExport, canShare: (files: File[]) => boolean = canShareFiles) {
    this.#run = run;
    this.#canShare = canShare;
  }

  async start(request: ExportRequest): Promise<void> {
    this.cancel();
    const controller = (this.#controller = new AbortController());
    const total = request.jobs.length;
    this.status = { kind: 'exporting', done: 0, total };
    try {
      const slides = await this.#run(request, {
        signal: controller.signal,
        onProgress: (done) => (this.status = { kind: 'exporting', done, total }),
      });
      if (!controller.signal.aborted) this.status = { kind: 'ready', slides, shareable: this.#canShare(toFiles(slides)) };
    } catch (error) {
      if (!controller.signal.aborted) this.status = { kind: 'failed', message: errorMessage(error) };
    }
  }

  cancel(): void {
    this.#controller?.abort();
    this.#controller = undefined;
    this.status = { kind: 'idle' };
  }
}
