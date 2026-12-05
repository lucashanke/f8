import type { Store } from '../lib/store.svelte';

/**
 * Dev-only datasets for stress-testing the UI (?data=worst and friends).
 * They enter through store.addFiles, exactly like photos from the picker.
 */
export const DATASETS = ['demo', 'worst', 'empty', 'one', 'many'] as const;
export type Dataset = (typeof DATASETS)[number];

type FakePhoto = { name: string; width: number; height: number } | { name: string; broken: true };

const landscape = (name: string) => ({ name, width: 4000, height: 3000 });
const portrait = (name: string) => ({ name, width: 3000, height: 4000 });

const DEMO: FakePhoto[] = [landscape('DSCF0042.jpg'), landscape('DSCF0043.jpg'), portrait('DSCF0051.jpg')];

const WORST: FakePhoto[] = [
  // Paired below, so the row reads "<long> + <long>" and both names share a prefix.
  landscape('IMG_20250914_183022_HDR_portrait_edited_edited.jpg'),
  landscape('IMG_20250914_183022_HDR_portrait_edited_edited (1).jpg'),
  portrait('Shinjuku crossing at dusk — the one with the umbrella (final v3, exported for Instagram).jpg'),
  portrait('a.jpg'),
  // A panorama and a very tall crop: both too much to crop, so they warn with their names.
  { name: 'PXL_20241105_183245123.PANO.jpg', width: 8000, height: 1400 },
  { name: 'Screenshot 2025-03-02 at 21.14.07.jpg', width: 1179, height: 5400 },
  portrait('王秀英的街拍.jpg'),
  portrait('صورة الشارع في القاهرة.jpg'),
  portrait('<b>bold</b> &amp; co.jpg'),
  portrait('🦊 street.jpg'),
  portrait('IMG_0001.jpg'),
  portrait('IMG_0001.jpg'),
  // Unreadable: one toast listing every name.
  { name: 'IMG_20250914_183022_HDR_portrait_edited_edited_edited.jpg', broken: true },
  { name: 'Shinjuku crossing at dusk — alternate.jpg', broken: true },
  { name: 'DSCF9999.jpg', broken: true },
];

const DATA: Record<Dataset, () => FakePhoto[]> = {
  demo: () => DEMO,
  worst: () => WORST,
  empty: () => [],
  one: () => [portrait('DSCF0042.jpg')],
  many: () =>
    Array.from({ length: 120 }, (_, i) => {
      const name = `IMG_${String(i + 1).padStart(4, '0')}.jpg`;
      return i % 3 ? landscape(name) : portrait(name);
    }),
};

const HUES = [8, 40, 95, 160, 205, 260, 310];

async function toFile(photo: FakePhoto, index: number): Promise<File> {
  if ('broken' in photo) return new File(['not a jpeg'], photo.name, { type: 'image/jpeg' });
  // Small stand-ins with the same aspect: the layout only cares about shape.
  const scale = 600 / Math.max(photo.width, photo.height);
  const canvas = new OffscreenCanvas(Math.round(photo.width * scale), Math.round(photo.height * scale));
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  const hue = HUES[index % HUES.length]!;
  gradient.addColorStop(0, `hsl(${hue} 45% 62%)`);
  gradient.addColorStop(1, `hsl(${hue} 35% 32%)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return new File([await canvas.convertToBlob({ type: 'image/jpeg' })], photo.name, { type: 'image/jpeg' });
}

export function datasetFromUrl(url: URL): Dataset | null {
  const value = url.searchParams.get('data');
  return DATASETS.find((d) => d === value) ?? null;
}

export async function loadDataset(store: Store, dataset: Dataset): Promise<void> {
  const photos = DATA[dataset]();
  await store.addFiles(await Promise.all(photos.map(toFile)));
  if (dataset === 'worst' && store.slides.length >= 2) {
    store.selection = [store.slides[0]!.id, store.slides[1]!.id];
    store.pairSelected();
  }
}
