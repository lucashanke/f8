import { flushSync } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { dropZone } from './drag';
import { buzz } from './haptics';
import { EASE_OUT, MS, prefersReducedMotion } from './motion';

/*
 * Dragging a print along the contact sheet: onto another's middle to pair,
 * near an edge to move it there (lib/drag.ts draws the line). The print
 * itself never moves: a copy follows the finger, and on the drop the store
 * changes and Svelte moves the prints, so nothing else touches its elements.
 *
 *     ▯   ▯ ┃ ▯   ▯        move: a caret where it would go
 *     ▯  [▯]  ▯   ▯        pair: the print it would join, outlined
 *          ↖ copy under the finger
 */

/** A print as it sits on screen, left to right. */
export interface Print {
  id: string;
  left: number;
  width: number;
}

export type Aim =
  | { kind: 'pair'; onto: string }
  /** `to`: the index the dragged print ends up at; `edge`: the x of the boundary it goes in at. */
  | { kind: 'move'; to: number; edge: number; side: 'before' | 'after' };

/** What dropping the print `dragged` at `x` would do, or null for nothing. */
export function aim(x: number, prints: readonly Print[], dragged: string, canPair: (id: string, ontoId: string) => boolean): Aim | null {
  const from = prints.findIndex((p) => p.id === dragged);
  if (from < 0 || !prints.length) return null;
  // The print under x, or the nearest one when x is in a gap or past either end.
  let j = 0;
  for (let k = 0; k < prints.length; k++) {
    const p = prints[k]!;
    const distance = x < p.left ? p.left - x : x > p.left + p.width ? x - p.left - p.width : 0;
    const best = prints[j]!;
    const bestDistance = x < best.left ? best.left - x : x > best.left + best.width ? x - best.left - best.width : 0;
    if (distance < bestDistance) j = k;
  }
  if (j === from) return null;
  const over = prints[j]!;
  const zone = dropZone(x, over.left, over.width);
  if (zone === 'pair') return canPair(dragged, over.id) ? { kind: 'pair', onto: over.id } : null;
  const at = zone === 'before' ? j : j + 1;
  const to = at > from ? at - 1 : at;
  if (to === from) return null;
  return { kind: 'move', to, edge: zone === 'before' ? over.left : over.left + over.width, side: zone };
}

export interface SheetDrag {
  /** Touch only: hold this long before a drag starts, so a quick swipe still scrolls. */
  holdMs: number;
  canPair(id: string, ontoId: string): boolean;
  /** What a drop here would do, for the sheet to show: a pair target, or a caret at `caret` (sheet px). */
  show(target: { pair: string | null; caret: number | null }): void;
  /** Pair them; returns the new pair's id, for the dragged copy to land on. */
  pair(id: string, ontoId: string): string | undefined;
  move(from: number, to: number): void;
}

const LIFT_SCALE = 1.08;
/** A mouse has to travel this far before a press becomes a drag. */
const MOUSE_SLOP = 4;
/** A finger that moves this far during the hold is scrolling, not dragging. */
const TOUCH_SLOP = 8;

/** On the contact sheet. Its prints are `[data-id]` children with a `.print` inside. */
export function sheetDrag(options: SheetDrag): Attachment<HTMLElement> {
  return (sheet) => {
    let drag: Drag | null = null;

    function onPointerDown(event: PointerEvent) {
      if (drag || event.button !== 0) return;
      const item = (event.target as Element).closest<HTMLElement>('[data-id]');
      if (!item || item.parentElement !== sheet) return;
      drag = new Drag(sheet, item, event, options, () => (drag = null));
    }

    sheet.addEventListener('pointerdown', onPointerDown);
    return () => {
      sheet.removeEventListener('pointerdown', onPointerDown);
      drag?.cancel();
    };
  };
}

/** One press on a print: waiting to lift, lifted and following the finger, then dropped. */
class Drag {
  readonly #sheet: HTMLElement;
  readonly #item: HTMLElement;
  readonly #id: string;
  readonly #options: SheetDrag;
  readonly #done: () => void;
  readonly #pointerId: number;
  readonly #start: { x: number; y: number };
  readonly #touch: boolean;
  #hold = 0;
  #copy: HTMLElement | null = null;
  /** The copy's offset from the finger, so it doesn't jump to centre under it. */
  #grab = { x: 0, y: 0 };
  #x = 0;
  #aim: Aim | null = null;
  #scroll = 0;

  constructor(sheet: HTMLElement, item: HTMLElement, event: PointerEvent, options: SheetDrag, done: () => void) {
    this.#sheet = sheet;
    this.#item = item;
    this.#id = item.dataset.id!;
    this.#options = options;
    this.#done = done;
    this.#pointerId = event.pointerId;
    this.#start = { x: event.clientX, y: event.clientY };
    this.#x = event.clientX;
    this.#touch = event.pointerType !== 'mouse';
    document.addEventListener('pointermove', this.#onMove, { passive: true });
    document.addEventListener('pointerup', this.#onUp);
    document.addEventListener('pointercancel', this.#onCancel);
    // Once lifted, the finger drags the print, not the sheet or the page.
    document.addEventListener('touchmove', this.#onTouchMove, { passive: false });
    document.addEventListener('contextmenu', this.#onContextMenu);
    if (this.#touch) this.#hold = window.setTimeout(() => this.#lift(), options.holdMs);
  }

  #onMove = (event: PointerEvent) => {
    if (event.pointerId !== this.#pointerId) return;
    this.#x = event.clientX;
    const moved = Math.hypot(event.clientX - this.#start.x, event.clientY - this.#start.y);
    if (!this.#copy) {
      if (this.#touch && moved > TOUCH_SLOP) this.#end();
      else if (!this.#touch && moved > MOUSE_SLOP) this.#lift();
      if (!this.#copy) return;
    }
    this.#copy.style.translate = `${event.clientX - this.#grab.x}px ${event.clientY - this.#grab.y}px`;
    this.#retarget();
  };

  #onUp = (event: PointerEvent) => {
    if (event.pointerId !== this.#pointerId) return;
    if (!this.#copy) return this.#end();
    // The press ends on the print it started on: that's not a tap.
    swallowNextClick();
    this.#drop();
  };

  #onCancel = (event: PointerEvent) => {
    if (event.pointerId === this.#pointerId) this.cancel();
  };

  #onTouchMove = (event: TouchEvent) => {
    if (this.#copy && event.cancelable) event.preventDefault();
  };

  #onContextMenu = (event: Event) => {
    if (this.#copy) event.preventDefault();
  };

  #lift() {
    const print = this.#item.querySelector<HTMLElement>('.print');
    const source = print?.querySelector('canvas');
    if (!print || !source) return this.#end();
    const box = print.getBoundingClientRect();
    this.#grab = { x: this.#start.x - box.left, y: this.#start.y - box.top };

    const copy = document.createElement('div');
    copy.className = 'lifted-print';
    copy.style.width = `${box.width}px`;
    copy.style.height = `${box.height}px`;
    copy.style.translate = `${this.#x - this.#grab.x}px ${box.top}px`;
    const canvas = document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext('2d')?.drawImage(source, 0, 0);
    copy.append(canvas);
    document.body.append(copy);
    this.#copy = copy;
    // Picked up: it grows a little under the finger, and its place stays behind, faint.
    requestAnimationFrame(() => (copy.style.scale = `${LIFT_SCALE}`));
    this.#item.style.opacity = '0.3';
    buzz();
    this.#scroll = requestAnimationFrame(this.#autoScroll);
    this.#retarget();
  }

  /** Near either end of the sheet, scroll it, so a print can go anywhere. */
  #autoScroll = () => {
    const box = this.#sheet.getBoundingClientRect();
    const edge = 32;
    const speed = this.#x < box.left + edge ? -6 : this.#x > box.right - edge ? 6 : 0;
    if (speed) {
      this.#sheet.scrollLeft += speed;
      this.#retarget();
    }
    this.#scroll = requestAnimationFrame(this.#autoScroll);
  };

  #prints(): Print[] {
    return [...this.#sheet.querySelectorAll<HTMLElement>(':scope > [data-id]')]
      .filter((el) => getComputedStyle(el).position !== 'absolute')
      .map((el) => {
        const box = el.getBoundingClientRect();
        return { id: el.dataset.id!, left: box.left, width: box.width };
      });
  }

  #retarget() {
    const next = aim(this.#x, this.#prints(), this.#id, this.#options.canPair);
    if (next?.kind === 'pair' && keyOf(next) !== keyOf(this.#aim)) buzz();
    this.#aim = next;
    const sheetBox = this.#sheet.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(this.#sheet).columnGap) || 0;
    const caret =
      next?.kind === 'move'
        ? next.edge + (next.side === 'before' ? -gap / 2 : gap / 2) - sheetBox.left + this.#sheet.scrollLeft
        : null;
    this.#options.show({ pair: next?.kind === 'pair' ? next.onto : null, caret });
  }

  #drop() {
    const target = this.#aim;
    const copy = this.#copy!;
    const from = this.#prints().findIndex((p) => p.id === this.#id);
    this.#item.style.opacity = '0';
    this.#finish();
    if (target?.kind === 'pair') {
      // Into the new pair, shrinking and fading as it pops up in the place it lands.
      const pairId = this.#options.pair(this.#id, target.onto);
      flushSync();
      this.#land(copy, pairId, { scale: 0.8, fade: true });
    } else if (target?.kind === 'move') {
      this.#options.move(from, target.to);
      flushSync();
      // Into its new place; the print shows again once the copy is down.
      this.#land(copy, this.#id, { scale: 1, fade: false }, () => (this.#item.style.opacity = ''));
    } else {
      // Nowhere to go: back where it came from.
      this.#land(copy, this.#id, { scale: 1, fade: false }, () => (this.#item.style.opacity = ''));
    }
  }

  /** Fly the copy onto the print with this id, wherever its slot is now, and remove it. */
  #land(copy: HTMLElement, id: string | undefined, { scale, fade }: { scale: number; fade: boolean }, then?: () => void) {
    const done = () => {
      copy.remove();
      then?.();
    };
    const item = id ? this.#sheet.querySelector<HTMLElement>(`:scope > [data-id="${id}"]`) : null;
    const print = item?.querySelector<HTMLElement>('.print');
    if (!item || !print || prefersReducedMotion()) return done();
    // From the layout, not the screen: the prints may be sliding (a FLIP) into these slots.
    const sheet = this.#sheet.getBoundingClientRect();
    const x = sheet.left - this.#sheet.scrollLeft + item.offsetLeft + print.offsetLeft + (print.offsetWidth - copy.offsetWidth) / 2;
    const y = sheet.top + item.offsetTop + print.offsetTop + (print.offsetHeight - copy.offsetHeight) / 2;
    const animation = copy.animate(
      [
        { translate: copy.style.translate, scale: getComputedStyle(copy).scale, opacity: 1 },
        { translate: `${x}px ${y}px`, scale: `${scale}`, opacity: fade ? 0 : 1 },
      ],
      { duration: MS.rowEnter, easing: EASE_OUT, fill: 'forwards' },
    );
    animation.onfinish = done;
  }

  #finish() {
    this.#options.show({ pair: null, caret: null });
    this.#end();
  }

  cancel() {
    if (this.#copy) {
      this.#copy.remove();
      this.#item.style.opacity = '';
      this.#options.show({ pair: null, caret: null });
    }
    this.#end();
  }

  #end() {
    clearTimeout(this.#hold);
    cancelAnimationFrame(this.#scroll);
    document.removeEventListener('pointermove', this.#onMove);
    document.removeEventListener('pointerup', this.#onUp);
    document.removeEventListener('pointercancel', this.#onCancel);
    document.removeEventListener('touchmove', this.#onTouchMove);
    document.removeEventListener('contextmenu', this.#onContextMenu);
    this.#done();
  }
}

/** Aims that read the same to the person dragging. */
function keyOf(a: Aim | null): string {
  return a === null ? '' : a.kind === 'pair' ? `pair ${a.onto}` : `move ${a.to}`;
}

/** The click that follows a drag's pointerup isn't a tap on the print. */
function swallowNextClick() {
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  document.addEventListener('click', swallow, { capture: true, once: true });
  // Not every drag ends in a click (a touch that moved far): don't eat the next real tap.
  setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 100);
}
