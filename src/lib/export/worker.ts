import { errorMessage } from '../describe';
import { exportSlides } from './pipeline';
import type { ExportRequest, ExportResponse } from './protocol';
import { canvasRenderer } from './render';

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ExportRequest>) => void) | null;
  postMessage(message: ExportResponse, transfer?: Transferable[]): void;
};

scope.onmessage = async ({ data: { jobs, options } }) => {
  try {
    for await (const slide of exportSlides(jobs, options, canvasRenderer)) {
      scope.postMessage({ type: 'slide', slide }, [slide.bytes.buffer]);
    }
    scope.postMessage({ type: 'done' });
  } catch (error) {
    scope.postMessage({ type: 'error', message: errorMessage(error) });
  }
};
