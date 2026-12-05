import { afterEach, describe, expect, it, vi } from 'vitest';
import { quintOut } from 'svelte/easing';
import css from '../src/app.css?raw';
import { EASE_IN_OUT, EASE_OUT, MS, barIn, pinAt, prefersReducedMotion, printIn, recordStanding, rowIn, rowMove, rowOut, toastIn, toastOut } from '../src/lib/motion';

/** A 300 × 70 row at rest, as flip() measures it. */
const node = { clientWidth: 300, clientHeight: 70, parentElement: null, style: {} } as unknown as HTMLElement;

/** A row Svelte has pinned with position: absolute, currently drawn at `at`. */
function pinnedRow(at: DOMRect, transform = '') {
  return { style: { position: 'absolute', transform }, getBoundingClientRect: () => at } as unknown as HTMLElement;
}

function rect(left: number, top: number, width = 300, height = 70): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top } as DOMRect;
}

/** flip() reads the element's computed transform; a row at rest has none. */
function stubComputedStyle() {
  vi.stubGlobal('getComputedStyle', () => ({ transform: 'none', transformOrigin: '150px 35px', zoom: '1' }));
}

function mockReducedMotion(matches: boolean) {
  const matchMedia = vi.fn((query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' && matches }));
  vi.stubGlobal('matchMedia', matchMedia);
  return matchMedia;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('prefersReducedMotion', () => {
  it('is false where matchMedia does not exist (tests, workers)', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('asks for exactly the reduced-motion query', () => {
    const matchMedia = mockReducedMotion(true);
    expect(prefersReducedMotion()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
  });

  it('follows the setting when it is off', () => {
    mockReducedMotion(false);
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('timing', () => {
  it('keeps exits shorter than entrances, so what arrives wins the crossfade', () => {
    expect(MS.rowExit).toBeLessThan(MS.rowEnter);
    expect(MS.toastExit).toBeLessThan(MS.toastEnter);
  });

  it('closes the gap in step with the entrance', () => {
    expect(MS.rowMove).toBe(MS.rowEnter);
  });

  it('keeps the bar, seen tens of times a day, the fastest entrance', () => {
    for (const ms of [MS.rowEnter, MS.toastEnter]) expect(MS.barEnter).toBeLessThan(ms);
  });

  it('stays inside the 300 ms budget for product UI', () => {
    for (const ms of Object.values(MS)) expect(ms).toBeLessThanOrEqual(300);
  });

  it('pairs quintOut and EASE_OUT with the same curve in app.css', () => {
    expect(EASE_OUT).toBe('cubic-bezier(0.23, 1, 0.32, 1)');
    expect(css).toContain(`--ease-out: ${EASE_OUT};`);
  });

  it('pairs EASE_IN_OUT with --ease-in-out in app.css', () => {
    expect(EASE_IN_OUT).toBe('cubic-bezier(0.77, 0, 0.175, 1)');
    expect(css).toContain(`--ease-in-out: ${EASE_IN_OUT};`);
  });

  it('lands a flying photo after the rows around it have settled', () => {
    expect(MS.flight).toBeGreaterThanOrEqual(MS.rowEnter);
    expect(MS.flight).toBeGreaterThanOrEqual(MS.rowMove);
  });

});

describe.each([
  { name: 'rowIn', fn: rowIn, from: 0.98, y: 0, duration: MS.rowEnter },
  { name: 'printIn', fn: printIn, from: 0.98, y: 0, duration: MS.rowEnter },
  { name: 'printIn (pop)', fn: (n: Element, p = {}) => printIn(n, { ...p, pop: true }), from: 0.85, y: 0, duration: MS.rowEnter },
  { name: 'rowOut', fn: rowOut, from: 0.97, y: 0, duration: MS.rowExit },
  { name: 'barIn', fn: barIn, from: 0.97, y: 0, duration: MS.barEnter },
  { name: 'toastIn', fn: toastIn, from: 0.97, y: 12, duration: MS.toastEnter },
  { name: 'toastOut', fn: toastOut, from: 0.97, y: 12, duration: MS.toastExit },
])('$name', ({ fn, from, y, duration }) => {
  it('uses its duration and the shared ease-out curve', () => {
    const config = fn(node, { reduced: false });
    expect(config.duration).toBe(duration);
    expect(config.easing).toBe(quintOut);
  });

  it(`starts at scale ${from}, ${y} px down, and comes to rest`, () => {
    const { css } = fn(node, { reduced: false });
    const shift = y ? `; translate: 0 ${y}px` : '';
    expect(css(0)).toBe(`opacity: 0; scale: ${from}${shift}`);
    expect(css(1)).toBe(`opacity: 1; scale: 1${y ? '; translate: 0 0px' : ''}`);
  });

  it('never scales below its start or past 1, nor travels past its start', () => {
    const { css } = fn(node, { reduced: false });
    for (let t = 0; t <= 1; t += 0.05) {
      const out = css(t);
      const scale = Number(/scale: ([\d.]+)/.exec(out)![1]);
      expect(scale).toBeGreaterThanOrEqual(from - 1e-9);
      expect(scale).toBeLessThanOrEqual(1 + 1e-9);
      const travel = Number(/translate: 0 ([\d.e-]+)px/.exec(out)?.[1] ?? 0);
      expect(travel).toBeGreaterThanOrEqual(-1e-9);
      expect(travel).toBeLessThanOrEqual(y + 1e-9);
    }
  });

  it('leaves transform alone, which Svelte uses to pin a leaving row in place', () => {
    const { css } = fn(node, { reduced: false });
    for (const t of [0, 0.5, 1]) expect(css(t)).not.toContain('transform');
  });

  it('keeps only the fade under reduced motion', () => {
    const { css, duration: d } = fn(node, { reduced: true });
    expect(d).toBe(duration);
    expect(css(0)).toBe('opacity: 0');
    expect(css(0.5)).toBe('opacity: 0.5');
    expect(css(1)).toBe('opacity: 1');
  });

  it('reads the system setting when not told', () => {
    mockReducedMotion(true);
    expect(fn(node).css(0)).toBe('opacity: 0');
    mockReducedMotion(false);
    expect(fn(node).css(0)).toContain('scale');
  });

  it('only fades when told to keep still, whatever the system setting', () => {
    mockReducedMotion(false);
    const { css, duration: d } = fn(node, { still: true });
    expect(d).toBe(duration);
    expect(css(0)).toBe('opacity: 0');
    expect(css(1)).toBe('opacity: 1');
  });

  it('takes no time when told to be instant', () => {
    expect(fn(node, { instant: true, reduced: false }).duration).toBe(0);
  });
});

describe('rowMove', () => {
  it('slides from the old slot to the new one with the row curve', () => {
    stubComputedStyle();
    const config = rowMove(node, { from: rect(0, 140), to: rect(0, 70) }, { reduced: false });
    expect(config.duration).toBe(MS.rowMove);
    expect(config.easing).toBe(quintOut);
    // At the start the row sits where it was: 70 px lower than its new slot.
    expect(config.css!(0, 1)).toContain('translate(0px, 70px)');
    expect(config.css!(1, 0)).toContain('translate(0px, 0px)');
  });

  it('jumps straight there under reduced motion', () => {
    stubComputedStyle();
    expect(rowMove(node, { from: rect(0, 140), to: rect(0, 70) }, { reduced: true }).duration).toBe(0);
  });

  it('reads the system setting when not told', () => {
    stubComputedStyle();
    mockReducedMotion(true);
    expect(rowMove(node, { from: rect(0, 140), to: rect(0, 70) }).duration).toBe(0);
  });

  it('does not replay a reorder Sortable already showed', () => {
    stubComputedStyle();
    expect(rowMove(node, { from: rect(0, 140), to: rect(0, 70) }, { instant: true, reduced: false }).duration).toBe(0);
  });
});

describe('pinAt', () => {
  it('nudges a pinned row back to where it stood before the change', () => {
    // Pairing rows 2 and 3 inserts the pair row above them, so Svelte pins them 92 px too low.
    const row = pinnedRow(rect(8, 244), 'translate(8px, 92px)');
    pinAt(row, rect(8, 152));
    expect(row.style.transform).toBe('translate(8px, 92px) translate(0px, -92px)');
  });

  it('starts the transform when Svelte left none', () => {
    const row = pinnedRow(rect(0, 100));
    pinAt(row, rect(8, 60));
    expect(row.style.transform).toBe('translate(8px, -40px)');
  });

  it('leaves a row that is already in place alone', () => {
    const row = pinnedRow(rect(8, 152), 'translate(8px, 0px)');
    pinAt(row, rect(8, 152));
    expect(row.style.transform).toBe('translate(8px, 0px)');
  });

  it('leaves a row Svelte did not pin, since it is still in the flow', () => {
    const row = { style: { position: '', transform: '' }, getBoundingClientRect: () => rect(0, 244) } as unknown as HTMLElement;
    pinAt(row, rect(0, 152));
    expect(row.style.transform).toBe('');
  });
});

describe('recordStanding', () => {
  function parentOf(children: { id: string; at: DOMRect }[]) {
    const querySelectorAll = vi.fn(() =>
      children.map(({ id, at }) => ({ dataset: { id }, getBoundingClientRect: () => at })),
    );
    return { parent: { querySelectorAll } as unknown as Element, querySelectorAll };
  }

  it('notes where each keyed child stands, by its id', () => {
    const { parent } = parentOf([
      { id: 'a', at: rect(0, 0) },
      { id: 'b', at: rect(60, 0) },
    ]);
    const rects = new Map<string, DOMRect>();
    recordStanding(parent, rects);
    expect([...rects]).toEqual([
      ['a', rect(0, 0)],
      ['b', rect(60, 0)],
    ]);
  });

  it('forgets children from before, which may since have left', () => {
    const { parent } = parentOf([{ id: 'b', at: rect(60, 0) }]);
    const rects = new Map([['gone', rect(0, 0)]]);
    recordStanding(parent, rects);
    expect([...rects.keys()]).toEqual(['b']);
  });

  it('looks only at direct children, not keyed things nested inside them', () => {
    const { parent, querySelectorAll } = parentOf([]);
    recordStanding(parent, new Map());
    expect(querySelectorAll).toHaveBeenCalledWith(':scope > [data-id]');
  });

  it('records nothing before the parent exists', () => {
    const rects = new Map([['a', rect(0, 0)]]);
    recordStanding(undefined, rects);
    expect(rects.size).toBe(0);
  });
});

describe('rowOut pinning', () => {
  it('pins the row before it fades when told where it stood', () => {
    const row = pinnedRow(rect(8, 244));
    rowOut(row, { before: rect(8, 152), reduced: false });
    expect(row.style.transform).toBe('translate(0px, -92px)');
  });

  it('touches nothing without a previous position', () => {
    const row = pinnedRow(rect(8, 244), 'translate(8px, 0px)');
    rowOut(row, { reduced: false });
    expect(row.style.transform).toBe('translate(8px, 0px)');
  });
});

describe('reduced motion in app.css', () => {
  it('never zeroes every duration, which would take the fades away too', () => {
    expect(css).not.toMatch(/transition-duration:\s*0s\s*!important/);
    expect(css).not.toMatch(/animation-duration:\s*0s\s*!important/);
  });

  it('only scales a pressed button when motion is welcome', () => {
    const motionOk = css.split('@media (prefers-reduced-motion: no-preference)')[1] ?? '';
    const outside = css.replace(motionOk, '');
    expect(motionOk).toContain('transform: scale(0.97)');
    expect(outside).not.toContain('scale(0.97)');
  });
});
