import { describe, expect, it, vi } from 'vitest';
import { Exporter } from '../../src/lib/export/exporter.svelte';
import type { ExportedSlide } from '../../src/lib/export/pipeline';
import type { ExportRequest, runExport } from '../../src/lib/export/protocol';

type RunOptions = Parameters<typeof runExport>[1];

/** A runExport stand-in the test drives by hand. */
function controlledRun() {
  const calls: { request: ExportRequest; options: RunOptions; resolve: (s: ExportedSlide[]) => void; reject: (e: unknown) => void }[] = [];
  const run = vi.fn(
    (request: ExportRequest, options: RunOptions = {}) =>
      new Promise<ExportedSlide[]>((resolve, reject) => {
        calls.push({ request, options, resolve, reject });
        options.signal?.addEventListener('abort', () => reject(options.signal!.reason));
      }),
  );
  return { run: run as unknown as typeof runExport, calls };
}

const request = (n: number): ExportRequest => ({
  jobs: Array.from({ length: n }, () => ({ name: 'x', layout: { width: 1080, height: 1440, placements: [], warnings: [], trimmed: 0 }, photos: {} })),
  options: { color: '#000000', sharpen: null },
});
const slide = (name: string): ExportedSlide => ({ name, bytes: new Uint8Array([1]) });
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('Exporter', () => {
  it('starts idle', () => {
    expect(new Exporter().status).toEqual({ kind: 'idle' });
  });

  it('goes exporting → ready, counting progress, and checks shareability on the finished files', async () => {
    const { run, calls } = controlledRun();
    const canShare = vi.fn((_files: File[]) => true);
    const exporter = new Exporter(run, canShare);
    const done = exporter.start(request(2));
    expect(exporter.status).toEqual({ kind: 'exporting', done: 0, total: 2 });
    calls[0]!.options!.onProgress!(1);
    expect(exporter.status).toEqual({ kind: 'exporting', done: 1, total: 2 });
    calls[0]!.resolve([slide('01_a.jpg'), slide('02_b.jpg')]);
    await done;
    expect(exporter.status).toEqual({ kind: 'ready', slides: [slide('01_a.jpg'), slide('02_b.jpg')], shareable: true });
    expect(canShare.mock.calls[0]![0].map((f: File) => [f.name, f.type])).toEqual([
      ['01_a.jpg', 'image/jpeg'],
      ['02_b.jpg', 'image/jpeg'],
    ]);
  });

  it('passes the request through untouched, with an abort signal', async () => {
    const { run, calls } = controlledRun();
    const req = request(1);
    void new Exporter(run, () => false).start(req);
    expect(calls[0]!.request).toBe(req);
    expect(calls[0]!.options!.signal).toBeInstanceOf(AbortSignal);
  });

  it('reports a failure with its message', async () => {
    const { run, calls } = controlledRun();
    const exporter = new Exporter(run, () => true);
    const done = exporter.start(request(1));
    calls[0]!.reject(new Error('01_x.jpg is not tagged sRGB'));
    await done;
    expect(exporter.status).toEqual({ kind: 'failed', message: '01_x.jpg is not tagged sRGB' });
  });

  it('cancel aborts the run and returns to idle without reporting a failure', async () => {
    const { run, calls } = controlledRun();
    const exporter = new Exporter(run, () => true);
    const done = exporter.start(request(3));
    exporter.cancel();
    expect(calls[0]!.options!.signal!.aborted).toBe(true);
    await done;
    expect(exporter.status).toEqual({ kind: 'idle' });
  });

  it('ignores a cancelled run that resolves anyway', async () => {
    const { run, calls } = controlledRun();
    const exporter = new Exporter(run, () => true);
    const done = exporter.start(request(1));
    const { resolve } = calls[0]!;
    exporter.cancel();
    resolve([slide('01_a.jpg')]);
    await done;
    expect(exporter.status).toEqual({ kind: 'idle' });
  });

  it('starting again cancels the previous run, whose late result changes nothing', async () => {
    const { run, calls } = controlledRun();
    const exporter = new Exporter(run, () => false);
    const first = exporter.start(request(1));
    const second = exporter.start(request(2));
    expect(calls[0]!.options!.signal!.aborted).toBe(true);
    await first;
    expect(exporter.status).toEqual({ kind: 'exporting', done: 0, total: 2 });
    calls[1]!.resolve([slide('01_a.jpg'), slide('02_b.jpg')]);
    await second;
    await flush();
    expect(exporter.status).toMatchObject({ kind: 'ready', shareable: false });
  });

  it('cancel is safe when nothing is running, and clears a finished result', async () => {
    const { run, calls } = controlledRun();
    const exporter = new Exporter(run, () => true);
    exporter.cancel();
    expect(exporter.status).toEqual({ kind: 'idle' });
    const done = exporter.start(request(1));
    calls[0]!.resolve([slide('01_a.jpg')]);
    await done;
    exporter.cancel();
    expect(exporter.status).toEqual({ kind: 'idle' });
  });
});
