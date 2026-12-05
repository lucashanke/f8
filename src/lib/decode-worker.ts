import { errorMessage } from './describe';
import { encodePreviews, type DecodeRequest, type DecodeResponse } from './decode-pixels';

/** Decodes picked photos and makes their previews off the main thread (see DecodeWorker in decode.ts). */
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<DecodeRequest>) => void) | null;
  postMessage(message: DecodeResponse): void;
};

scope.onmessage = async ({ data: { id, file } }) => {
  try {
    scope.postMessage({ id, ok: true, photo: await encodePreviews(file) });
  } catch (error) {
    scope.postMessage({ id, ok: false, message: errorMessage(error) });
  }
};
