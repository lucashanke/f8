import { zipSync } from 'fflate';
import type { ExportedSlide } from './pipeline';

export const ZIP_NAME = 'carousel.zip';

export type ShareNavigator = Pick<Navigator, 'share'> & Partial<Pick<Navigator, 'canShare'>>;

export const toFiles = (slides: readonly ExportedSlide[]): File[] =>
  slides.map((s) => new File([s.bytes], s.name, { type: 'image/jpeg' }));

/** A stored (uncompressed) zip: JPEGs don't compress further, and storing is instant. */
export const zipSlides = (slides: readonly ExportedSlide[]): Blob =>
  new Blob([zipSync(Object.fromEntries(slides.map((s) => [s.name, [s.bytes, { level: 0 }]])))], { type: 'application/zip' });

/** Whether the share sheet takes these files (iOS and Android do; most desktops don't). */
export function canShareFiles(files: File[], nav: Partial<ShareNavigator> = navigator): boolean {
  try {
    return typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files });
  } catch {
    return false;
  }
}

/**
 * Open the share sheet with every slide at once, in carousel order. Must run in
 * a tap handler: browsers only allow sharing on a user gesture. Closing the
 * sheet without picking anything isn't an error.
 */
export async function shareFiles(files: File[], nav: ShareNavigator = navigator): Promise<'shared' | 'cancelled'> {
  try {
    await nav.share({ files });
    return 'shared';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    throw error;
  }
}

/** Save a blob through a temporary link, the only way that works on every browser. */
export function downloadBlob(blob: Blob, name: string, doc: Document = document): void {
  const url = URL.createObjectURL(blob);
  const link = doc.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Revoke later: some browsers start the download after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
