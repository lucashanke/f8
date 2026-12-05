import { describe, expect, it } from 'vitest';
import {
  errorMessage,
  pairErrorText,
  percent,
  slideCount,
  slideNote,
  slideNumber,
  tooManyText,
  unreadableText,
  warningText,
} from '../src/lib/describe';
import { makeFrame } from '../src/lib/layout/frame';
import { layoutSlide, makePhoto } from '../src/lib/layout/layout';
import type { Slide } from '../src/lib/layout/types';
import { DEFAULT_SETTINGS } from '../src/lib/settings';
import { landscape, pairOf, portrait, singleOf } from './factories';

const frame = makeFrame(DEFAULT_SETTINGS);
const note = (slide: Slide) => slideNote(slide, layoutSlide(slide, frame));

describe('percent', () => {
  it('rounds like Python {:.0%}, ties to even', () => {
    expect(percent(0.0918)).toBe('9%');
    expect(percent(0.0115)).toBe('1%');
    expect(percent(0.025)).toBe('2%');
    expect(percent(0.035)).toBe('4%');
    expect(percent(0)).toBe('0%');
  });
});

describe('slideNote', () => {
  it.each<[string, Slide, string]>([
    ['2:3 portrait', singleOf(portrait('a')), 'Portrait, 9% trimmed'],
    ['portrait at the window ratio', singleOf(makePhoto('a', 994, 1354)), 'Portrait'],
    ['square, past max crop', singleOf(makePhoto('a', 4000, 4000)), 'Portrait, banded'],
    ['single landscape', singleOf(landscape('a')), 'Landscape, banded'],
    ['stacked 3:2 pair', pairOf(landscape('a'), landscape('b')), 'Stacked pair, 1% trimmed'],
    ['two portraits', pairOf(portrait('a'), portrait('b')), 'Side by side, banded'],
  ])('%s', (_, slide, expected) => {
    expect(note(slide)).toBe(expected);
  });
});

describe('warningText', () => {
  const nameOf = (id: string) => `photo ${id}`;

  it('names the photo and the crop it would need', () => {
    expect(warningText({ kind: 'crop-too-large', photoId: 'a', lost: 0.266 }, nameOf)).toBe(
      "photo a would need a 27% crop, so it's shown whole with bands.",
    );
  });

  it('suggests pairing a single landscape and splitting side-by-side portraits', () => {
    expect(warningText({ kind: 'single-landscape', photoId: 'a' }, nameOf)).toMatch(/Pair it with another landscape/);
    expect(warningText({ kind: 'side-by-side', photoIds: ['a', 'b'] }, nameOf)).toMatch(/separate slides/);
  });
});

describe('pairErrorText and tooManyText', () => {
  it('explains why a mixed pair is refused', () => {
    expect(pairErrorText('mixed')).toMatch(/landscape and a portrait can't share a frame/);
    expect(pairErrorText('not-singles')).toMatch(/Unpair first/);
  });

  it('warns only past 20 slides, with how many to remove', () => {
    expect(tooManyText(20)).toBeNull();
    expect(tooManyText(0)).toBeNull();
    expect(tooManyText(23)).toBe('Instagram allows 20 slides per carousel. Remove 3 to post them all.');
  });
});

describe('unreadableText', () => {
  const tail = '. Use JPEG, PNG or WebP.';

  it('names a single file', () => {
    expect(unreadableText(['IMG_1.HEIC'])).toBe(`Couldn't read IMG_1.HEIC${tail}`);
  });

  it('names both of two files', () => {
    expect(unreadableText(['a.heic', 'b.tif'])).toBe(`Couldn't read a.heic and b.tif${tail}`);
  });

  it('names the first and counts the rest past two, so the toast stays short', () => {
    expect(unreadableText(['a.heic', 'b.tif', 'c.raw'])).toBe(`Couldn't read a.heic and 2 more${tail}`);
    const many = Array.from({ length: 40 }, (_, i) => `IMG_20250914_183022_HDR_portrait_edited_${i}.HEIC`);
    const text = unreadableText(many);
    expect(text).toBe(`Couldn't read ${many[0]} and 39 more${tail}`);
    for (const name of many.slice(1)) expect(text).not.toContain(name);
  });

  it('keeps names exactly as given, punctuation and all', () => {
    expect(unreadableText(['<b>x</b> &amp; y.jpg'])).toBe(`Couldn't read <b>x</b> &amp; y.jpg${tail}`);
  });
});

describe('slideNumber', () => {
  it('is 1-based and two digits, matching exported file names', () => {
    expect([0, 8, 9, 19].map(slideNumber)).toEqual(['01', '09', '10', '20']);
  });
});

describe('slideCount', () => {
  it('pluralises', () => {
    expect([0, 1, 2, 20].map(slideCount)).toEqual(['0 slides', '1 slide', '2 slides', '20 slides']);
  });
});

describe('errorMessage', () => {
  it('uses an Error’s message and stringifies anything else', () => {
    expect(errorMessage(new TypeError('bad'))).toBe('bad');
    expect(errorMessage(new DOMException('gone', 'AbortError'))).toBe('gone');
    expect(errorMessage('plain')).toBe('plain');
    expect(errorMessage(42)).toBe('42');
    expect(errorMessage(undefined)).toBe('undefined');
  });
});
