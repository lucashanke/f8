import { MAX_SLIDES, type PairError } from './carousel';
import { isLandscape, pairKind } from './layout/layout';
import { pyRound } from './layout/math';
import type { LayoutWarning, Slide, SlideLayout } from './layout/types';

/** Python's `{:.0%}`. */
export function percent(fraction: number): string {
  return `${pyRound(fraction * 100)}%`;
}

/** One-line summary of what happened to a slide, e.g. "Stacked pair, 1% cropped". */
export function slideNote(slide: Slide, layout: SlideLayout): string {
  const trimmed = layout.trimmed ? `, ${percent(layout.trimmed)} cropped` : '';
  if (slide.kind === 'pair') return pairKind(...slide.photos) === 'stacked' ? `Stacked pair${trimmed}` : 'Side by side, with bands';
  if (isLandscape(slide.photo)) return 'Landscape, with bands';
  return layout.warnings.length ? 'Portrait, with bands' : `Portrait${trimmed}`;
}

export function warningText(warning: LayoutWarning, nameOf: (photoId: string) => string): string {
  switch (warning.kind) {
    case 'single-landscape':
      return 'This landscape has bands above and below. Pair it with another landscape to fill the frame.';
    case 'crop-too-large':
      return `${nameOf(warning.photoId)} would lose ${percent(warning.lost)} to a crop, so it's shown whole with bands instead.`;
    case 'side-by-side':
      return 'Two portraits side by side come out small. They may look better as separate slides.';
  }
}

export function pairErrorText(reason: PairError): string {
  return reason === 'mixed'
    ? "A landscape and a portrait can't share a slide, because one would end up tiny. They stay as two slides."
    : 'You can only pair two single photos. Unpair that slide first.';
}

/** "01", "02" … as in the list and the exported file names. */
export const slideNumber = (index: number): string => String(index + 1).padStart(2, '0');

export const slideCount = (count: number): string => `${count} ${count === 1 ? 'slide' : 'slides'}`;

export const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Names one or two files; past that, the first and a count, so the toast stays short. */
export function unreadableText(names: readonly string[]): string {
  const which = names.length <= 2 ? names.join(' and ') : `${names[0]} and ${names.length - 1} more`;
  return `Couldn't open ${which}. Try a JPEG, PNG or WebP.`;
}

export function tooManyText(count: number): string | null {
  const extra = count - MAX_SLIDES;
  if (extra <= 0) return null;
  return `Instagram takes up to ${MAX_SLIDES} slides in a carousel. Remove ${extra} to post the rest.`;
}
