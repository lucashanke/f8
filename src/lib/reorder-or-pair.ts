import Sortable from 'sortablejs';
import type { Attachment } from 'svelte/attachments';
import { REORDER_EDGES, dropZone } from './drag';
import { buzz } from './haptics';
import { EASE_OUT, prefersReducedMotion } from './motion';

export interface ReorderOrPair {
  /** Drag only by this part of a row (the grip). */
  handle: string;
  /** Class for the slide's own place while its copy is dragged. */
  ghostClass: string;
  /** Set while a drop that Sortable already slid into place is reconciled, so it isn't replayed. */
  drop: { settled: boolean };
  canPair(id: string, ontoId: string): boolean;
  /** The slide the dragged one would pair with if dropped now, or null. */
  target(ontoId: string | null): void;
  pair(id: string, ontoId: string): void;
  move(from: number, to: number): void;
}

/**
 * The slide list: drag a row (a child with data-id) onto another to pair them,
 * or near another's edge to reorder; lib/drag.ts draws the line. SortableJS
 * moves the rows while the finger is down. The contact sheet, whose prints
 * Svelte animates in and out, has its own drag that leaves them alone (lib/sheet-drag.ts).
 */
export function reorderOrPair(options: ReorderOrPair): Attachment<HTMLElement> {
  return (container) => {
    let dragged = '';
    let target: string | null = null;
    let nextNode: Node | null = null;

    function aim(ontoId: string | null) {
      if (ontoId === target) return;
      target = ontoId;
      options.target(ontoId);
      if (ontoId) buzz();
    }

    // Sortable only reorders near a row's edges; this watches the middle band.
    function track(event: PointerEvent) {
      const slide = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-id]');
      const id = slide?.dataset.id;
      if (!slide || !id || id === dragged || slide.parentElement !== container) return aim(null);
      const box = slide.getBoundingClientRect();
      aim(dropZone(event.clientY, box.top, box.height) === 'pair' && options.canPair(dragged, id) ? id : null);
    }

    const sortable = Sortable.create(container, {
      draggable: '[data-id]',
      handle: options.handle,
      forceFallback: true,
      // The floating copy goes on <body>, so the container only ever holds Svelte's own nodes.
      fallbackOnBody: true,
      // Slides making way for the dragged one: same curve as everything else, no slide under reduced motion.
      animation: prefersReducedMotion() ? 0 : 150,
      easing: EASE_OUT,
      ghostClass: options.ghostClass,
      invertSwap: true,
      invertedSwapThreshold: REORDER_EDGES,
      onStart({ item }) {
        dragged = item.dataset.id ?? '';
        nextNode = item.nextSibling;
        document.addEventListener('pointermove', track, { passive: true });
      },
      onEnd({ item, from, oldIndex, newIndex }) {
        document.removeEventListener('pointermove', track);
        const onto = target;
        aim(null);
        if (oldIndex === undefined || newIndex === undefined) return;
        options.drop.settled = oldIndex !== newIndex;
        // Svelte reads the flag while it reconciles, which finishes before the next frame.
        requestAnimationFrame(() => (options.drop.settled = false));
        // Put the slide back exactly where Svelte left it (before its old next node, which may be
        // Svelte's own end marker rather than a slide), then let state drive the change.
        if (oldIndex !== newIndex) from.insertBefore(item, nextNode);
        if (onto) options.pair(dragged, onto);
        else if (oldIndex !== newIndex) options.move(oldIndex, newIndex);
      },
    });
    return () => {
      document.removeEventListener('pointermove', track);
      sortable.destroy();
    };
  };
}
