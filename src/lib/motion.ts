import { flushSync } from 'svelte';
import { flip } from 'svelte/animate';
import { quintOut } from 'svelte/easing';
import type { AnimationConfig } from 'svelte/animate';
import type { TransitionConfig } from 'svelte/transition';

/**
 * Every enter, exit and move Svelte runs in JS. quintOut is the JS twin of
 * app.css's --ease-out, cubic-bezier(0.23, 1, 0.32, 1).
 *
 * Rows, when the list changes:
 *
 *   pair:    [A] [B] [C]  →  A and B fade out where they stand,
 *                            [A+B] fades in on A's spot, C slides up
 *
 * Everything starts on the same frame; exits are shorter so what arrives wins.
 */
export const MS = {
  rowEnter: 220,
  rowExit: 160,
  rowMove: 220,
  /** Seen tens of times a day, so the fastest. */
  barEnter: 160,
  toastEnter: 260,
  toastExit: 180,
  /** A photo flying to its new place after a pair, unpair or swap (lib/flight.ts). */
  flight: 280,
} as const;

/** app.css's --ease-out, for JS that takes a CSS curve (SortableJS). */
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** app.css's --ease-in-out, for something moving from one place on screen to another. */
export const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';

/** Svelte runs these in JS, so app.css's reduced-motion rule can't reach them. */
export function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** `still`: fade only, as when the row's photo flies in on its own (lib/flight.ts). */
type Params = { instant?: boolean; reduced?: boolean; still?: boolean };

/** How far an element travels on the way in or out: from `scale` and `y` px down, to rest. */
type Path = { scale: number; y?: number; duration: number };

/** Reduced motion keeps the fade and drops the movement. */
function appear({ scale, y = 0, duration }: Path, { instant = false, reduced = prefersReducedMotion(), still = false }: Params) {
  return {
    duration: instant ? 0 : duration,
    easing: quintOut,
    // `scale` and `translate`, not `transform`: Svelte pins a leaving row with an inline transform.
    css: (t: number) => {
      if (reduced || still) return `opacity: ${t}`;
      const css = `opacity: ${t}; scale: ${scale + (1 - scale) * t}`;
      return y ? `${css}; translate: 0 ${(1 - t) * y}px` : css;
    },
  } satisfies TransitionConfig;
}

export const rowIn = (_node: Element, params: Params = {}) => appear({ scale: 0.98, duration: MS.rowEnter }, params);

/**
 * A print coming onto the contact sheet. `pop`: it's the pair just made by a
 * drop, so it comes up from further down, as the dragged print shrinks into it.
 */
export const printIn = (_node: Element, { pop = false, ...params }: Params & { pop?: boolean } = {}) =>
  appear({ scale: pop ? 0.85 : 0.98, duration: MS.rowEnter }, params);

/** The bottom bar swapping between views and the selection toolbar: in only, the old bar just goes. */
export const barIn = (_node: Element, params: Params = {}) => appear({ scale: 0.97, duration: MS.barEnter }, params);

/** Toasts rise in from just below and leave the same way. */
export const toastIn = (_node: Element, params: Params = {}) =>
  appear({ scale: 0.97, y: 12, duration: MS.toastEnter }, params);

export const toastOut = (_node: Element, params: Params = {}) =>
  appear({ scale: 0.97, y: 12, duration: MS.toastExit }, params);

/** `before`: where the row stood before the change that removed it. */
export function rowOut(node: HTMLElement, { before, ...params }: Params & { before?: DOMRect } = {}) {
  if (before) pinAt(node, before);
  return appear({ scale: 0.97, duration: MS.rowExit }, params);
}

/**
 * Svelte pins a leaving row with position: absolute where it measured it, but it
 * measures after inserting the rows that replace it, so a pair or unpair pins
 * the old rows one row too low. Nudge a pinned row back to where it stood.
 */
export function pinAt(node: HTMLElement, before: DOMRect): void {
  if (node.style.position !== 'absolute') return;
  const now = node.getBoundingClientRect();
  const dx = before.left - now.left;
  const dy = before.top - now.top;
  if (dx || dy) node.style.transform = `${node.style.transform} translate(${dx}px, ${dy}px)`.trimStart();
}

/**
 * Note where each keyed child (`data-id`) of `parent` stands, just before a
 * change, so rowOut can pin the ones that leave right there.
 */
export function recordStanding(parent: Element | undefined, rects: Map<string, DOMRect>): void {
  rects.clear();
  for (const child of parent?.querySelectorAll<HTMLElement>(':scope > [data-id]') ?? []) {
    rects.set(child.dataset.id!, child.getBoundingClientRect());
  }
}

/** Slide to the new slot; reduced motion jumps there. */
export function rowMove(
  node: Element,
  rects: { from: DOMRect; to: DOMRect },
  { instant = false, reduced = prefersReducedMotion() }: Params = {},
): AnimationConfig {
  return flip(node, rects, { duration: instant || reduced ? 0 : MS.rowMove, easing: quintOut });
}

/**
 * Run a view change as a View Transition, so whatever carries a matching
 * view-transition-name (the slide you were on) morphs from its old place to its
 * new one and the rest crossfades. Reduced motion, or a browser without it, just switches.
 */
export function viewTransition(update: () => void): void {
  if (typeof document.startViewTransition !== 'function' || prefersReducedMotion()) {
    update();
    return;
  }
  document.startViewTransition(() => {
    update();
    flushSync();
  });
}
