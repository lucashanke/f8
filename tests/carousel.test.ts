import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addPhotos, move, pair, remove, setAnchor, single, swap, unpair, type CarouselSlide } from '../src/lib/carousel';
import { slidePhotos } from '../src/lib/layout/layout';
import { landscape as L, portrait as P, pairOf, singleOf } from './factories';

const photoIds = (slides: readonly CarouselSlide[]) => slides.map((s) => slidePhotos(s).map((p) => p.id).join('+'));
const frozen = (slides: CarouselSlide[]) => Object.freeze(slides.map((s) => Object.freeze(s)));

describe('single', () => {
  it('gives each new slide a fresh id unless one is given', () => {
    const a = single(L('a'));
    const b = single(L('a'));
    expect(a.id).not.toBe(b.id);
    expect(single(L('a'), 'x').id).toBe('x');
  });
});

describe('addPhotos', () => {
  it('appends each photo as a single, in pick order', () => {
    const slides = addPhotos([singleOf(L('a'))], [L('b'), P('c')]);
    expect(photoIds(slides)).toEqual(['a', 'b', 'c']);
    expect(slides.every((s) => s.kind === 'single')).toBe(true);
    expect(new Set(slides.map((s) => s.id)).size).toBe(3);
  });
});

describe('move', () => {
  const slides = frozen(['a', 'b', 'c', 'd'].map((id) => singleOf(L(id))));

  it.each([
    [0, 2, ['b', 'c', 'a', 'd']],
    [3, 0, ['d', 'a', 'b', 'c']],
    [1, 1, ['a', 'b', 'c', 'd']],
    [0, 99, ['b', 'c', 'd', 'a']],
    [2, -5, ['c', 'a', 'b', 'd']],
  ])('moves %d to %d', (from, to, expected) => {
    expect(photoIds(move(slides, from, to))).toEqual(expected);
  });

  it('ignores a missing source index', () => {
    expect(photoIds(move(slides, 9, 0))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('is a permutation that lands the slide at the target, keeping slide objects', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 3 }), fc.integer({ min: 0, max: 3 }), (from, to) => {
        const result = move(slides, from, to);
        expect(photoIds(result).sort()).toEqual(['a', 'b', 'c', 'd']);
        expect(result[to]).toBe(slides[from]);
      }),
    );
  });
});

describe('pair', () => {
  const slides = frozen([singleOf(L('a')), singleOf(P('p')), singleOf(L('b')), singleOf(P('q'))]);

  it('stacks two landscapes at the earlier position, earlier photo first, whichever was tapped first', () => {
    for (const [i, j] of [
      [0, 2],
      [2, 0],
    ] as const) {
      const result = pair(slides, i, j);
      expect(result.ok && result.slides).toEqual([
        { id: expect.any(String), kind: 'pair', photos: [L('a'), L('b')] },
        slides[1],
        slides[3],
      ]);
    }
  });

  it('gives the new pair its own id', () => {
    const result = pair(slides, 0, 2);
    expect(result.ok && result.slides[0]!.id).not.toMatch(/^(a|b)$/);
  });

  it('pairs two portraits', () => {
    const result = pair(slides, 1, 3);
    expect(result.ok && photoIds(result.slides)).toEqual(['a', 'p+q', 'b']);
  });

  it('refuses a landscape with a portrait', () => {
    expect(pair(slides, 0, 1)).toEqual({ ok: false, reason: 'mixed' });
  });

  it('refuses a slide with itself, a missing index, or an existing pair', () => {
    expect(pair(slides, 1, 1)).toEqual({ ok: false, reason: 'not-singles' });
    expect(pair(slides, 0, 9)).toEqual({ ok: false, reason: 'not-singles' });
    expect(pair([pairOf(L('x'), L('y')), singleOf(L('z'))], 0, 1)).toEqual({ ok: false, reason: 'not-singles' });
  });
});

describe('unpair and swap', () => {
  const slides = frozen([singleOf(L('a')), pairOf(L('b'), L('c')), singleOf(L('d'))]);

  it('unpair puts both photos back as singles in place, in order', () => {
    const result = unpair(slides, 1);
    expect(photoIds(result)).toEqual(['a', 'b', 'c', 'd']);
    expect(result.every((s) => s.kind === 'single')).toBe(true);
    expect(result[0]).toBe(slides[0]);
  });

  it('pair then unpair restores the original order', () => {
    const singles = [singleOf(L('a')), singleOf(L('b')), singleOf(L('c'))];
    const paired = pair(singles, 0, 1);
    expect(paired.ok && photoIds(unpair(paired.slides, 0))).toEqual(['a', 'b', 'c']);
  });

  it('swap reverses the pair but keeps its id, and twice is the identity', () => {
    const swapped = swap(slides, 1);
    expect(photoIds(swapped)).toEqual(['a', 'c+b', 'd']);
    expect(swapped[1]!.id).toBe('b+c');
    expect(swap(swapped, 1)).toEqual(slides);
  });

  it('unpair and swap leave singles alone', () => {
    expect(unpair(slides, 0)).toEqual(slides);
    expect(swap(slides, 2)).toEqual(slides);
  });
});

describe('remove', () => {
  it('drops the slides with the given ids, keeping the rest in order', () => {
    const slides = [singleOf(L('a')), singleOf(L('b')), singleOf(L('c'))];
    expect(photoIds(remove(slides, new Set(['a', 'c'])))).toEqual(['b']);
    expect(photoIds(remove(slides, new Set(['zzz'])))).toEqual(['a', 'b', 'c']);
  });
});

describe('setAnchor', () => {
  const slides = frozen([singleOf(P('a')), pairOf(L('b'), L('c')), singleOf(P('d'))]);

  it('changes only the matching photo, in singles and pairs', () => {
    const result = setAnchor(slides, 'c', 'bottom');
    expect(result.flatMap(slidePhotos).map((p) => p.anchor)).toEqual(['center', 'center', 'bottom', 'center']);
    expect(setAnchor(result, 'a', 'top').flatMap(slidePhotos).map((p) => p.anchor)).toEqual([
      'top',
      'center',
      'bottom',
      'center',
    ]);
  });

  it('returns untouched slides as the same objects, so their layouts are reused', () => {
    const result = setAnchor(slides, 'c', 'bottom');
    expect(result[0]).toBe(slides[0]);
    expect(result[1]).not.toBe(slides[1]);
    expect(result[1]!.id).toBe(slides[1]!.id);
    expect(result[2]).toBe(slides[2]);
  });
});
