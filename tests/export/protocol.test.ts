import { describe, expect, it, vi } from 'vitest';
import type { ExportedSlide } from '../../src/lib/export/pipeline';
import { runExport, type ExportRequest, type ExportResponse, type WorkerLike } from '../../src/lib/export/protocol';

class FakeWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  posted: ExportRequest[] = [];
  terminate = vi.fn();
  postMessage(message: ExportRequest) {
    this.posted.push(message);
  }
  send(data: ExportResponse) {
    this.onmessage?.({ data } as MessageEvent<ExportResponse>);
  }
  fail(message: string) {
    this.onerror?.({ message } as ErrorEvent);
  }
}

const REQUEST: ExportRequest = { jobs: [], options: { color: '#000000', sharpen: null } };
const slide = (name: string): ExportedSlide => ({ name, bytes: new Uint8Array([1]) });

describe('runExport', () => {
  it('posts the request, reports a running count and resolves with all of them', async () => {
    const worker = new FakeWorker();
    const onProgress = vi.fn();
    const result = runExport(REQUEST, { onProgress }, worker);
    expect(worker.posted).toEqual([REQUEST]);
    worker.send({ type: 'slide', slide: slide('01_a.jpg') });
    worker.send({ type: 'slide', slide: slide('02_b.jpg') });
    expect(onProgress.mock.calls).toEqual([[1], [2]]);
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.send({ type: 'done' });
    await expect(result).resolves.toEqual([slide('01_a.jpg'), slide('02_b.jpg')]);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('rejects with the worker’s message and terminates it', async () => {
    const worker = new FakeWorker();
    const result = runExport(REQUEST, {}, worker);
    worker.send({ type: 'error', message: '02_b.jpg is not tagged sRGB' });
    await expect(result).rejects.toThrow('02_b.jpg is not tagged sRGB');
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('rejects when the worker itself crashes, with a fallback message', async () => {
    const worker = new FakeWorker();
    const result = runExport(REQUEST, {}, worker);
    worker.fail('');
    await expect(result).rejects.toThrow('Export worker failed');
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('stops listening once settled, so late messages change nothing', async () => {
    const worker = new FakeWorker();
    const result = runExport(REQUEST, {}, worker);
    worker.send({ type: 'done' });
    await result;
    expect(worker.onmessage).toBeNull();
    expect(worker.onerror).toBeNull();
  });

  it('aborts: rejects with the signal’s reason and terminates the worker', async () => {
    const worker = new FakeWorker();
    const controller = new AbortController();
    const result = runExport(REQUEST, { signal: controller.signal }, worker);
    worker.send({ type: 'slide', slide: slide('01_a.jpg') });
    controller.abort(new DOMException('Closed', 'AbortError'));
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('never starts when the signal is already aborted', async () => {
    const worker = new FakeWorker();
    const controller = new AbortController();
    controller.abort();
    await expect(runExport(REQUEST, { signal: controller.signal }, worker)).rejects.toBeDefined();
    expect(worker.posted).toEqual([]);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('removes its abort listener once done', async () => {
    const worker = new FakeWorker();
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    const result = runExport(REQUEST, { signal: controller.signal }, worker);
    worker.send({ type: 'done' });
    await result;
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
    controller.abort();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
});
