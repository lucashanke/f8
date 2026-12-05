<script lang="ts">
  import Sortable from 'sortablejs';
  import { untrack } from 'svelte';
  import { store } from '../lib/app-store';
  import { slideCount, slideNote, slideNumber, tooManyText } from '../lib/describe';
  import { REORDER_EDGES, dropZone } from '../lib/drag';
  import { slidePhotos } from '../lib/layout/layout';
  import { arrivesByAir } from '../lib/flight';
  import { tick } from '../lib/haptics';
  import { EASE_OUT, prefersReducedMotion, rowIn, rowMove, rowOut } from '../lib/motion';
  import Icon from './Icon.svelte';
  import SlideCanvas from './SlideCanvas.svelte';

  let list: HTMLOListElement;
  /** The row the dragged slide would pair with if dropped now. */
  let pairTarget = $state<string | null>(null);
  /** Set when a drop lands after Sortable already slid the rows on screen, so the list doesn't replay it. */
  const drop = { settled: false };
  /** Where each row stood before the latest change, for rowOut to pin leaving rows. */
  const before = new Map<string, DOMRect>();

  $effect.pre(() => {
    void store.slides;
    untrack(() => {
      before.clear();
      for (const row of list?.querySelectorAll<HTMLElement>('li[data-id]') ?? []) {
        before.set(row.dataset.id!, row.getBoundingClientRect());
      }
    });
  });

  $effect(() => {
    let dragged = '';
    let nextNode: Node | null = null;

    // Sortable only reorders near a row's edges (see lib/drag.ts); this watches the middle band.
    function track(event: PointerEvent) {
      const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('li[data-id]');
      const id = row?.dataset.id;
      if (!row || !id || id === dragged) {
        pairTarget = null;
        return;
      }
      const { top, height } = row.getBoundingClientRect();
      pairTarget = dropZone(event.clientY, top, height) === 'pair' && store.canPair(dragged, id) ? id : null;
    }

    const sortable = Sortable.create(list, {
      handle: '.handle',
      forceFallback: true,
      // The floating copy goes on <body>, so the list only ever holds Svelte's own nodes.
      fallbackOnBody: true,
      // Rows making way for the dragged one: same curve as everything else, no slide under reduced motion.
      animation: prefersReducedMotion() ? 0 : 150,
      easing: EASE_OUT,
      ghostClass: 'ghost-row',
      invertSwap: true,
      invertedSwapThreshold: REORDER_EDGES,
      onStart({ item }) {
        dragged = item.dataset.id ?? '';
        nextNode = item.nextSibling;
        document.addEventListener('pointermove', track, { passive: true });
      },
      onEnd({ item, from, oldIndex, newIndex }) {
        document.removeEventListener('pointermove', track);
        const target = pairTarget;
        pairTarget = null;
        if (oldIndex === undefined || newIndex === undefined) return;
        drop.settled = oldIndex !== newIndex;
        // Svelte reads the flag while it reconciles, which finishes before the next frame.
        requestAnimationFrame(() => (drop.settled = false));
        // Put the row back exactly where Svelte left it (before its old next node, which may be
        // Svelte's own end marker rather than a row), then let state drive the change.
        if (oldIndex !== newIndex) from.insertBefore(item, nextNode);
        if (target) store.pairOnto(dragged, target);
        else if (oldIndex !== newIndex) store.move(oldIndex, newIndex);
      },
    });
    return () => {
      document.removeEventListener('pointermove', track);
      sortable.destroy();
    };
  });

  /** A photo's first thumbnail comes up out of the paper, like a print in the developer tray; only once. */
  function develop(photos: readonly { id: string }[]) {
    return (thumb: HTMLElement) => {
      if (!photos.some((p) => store.fresh.delete(p.id))) return;
      thumb.classList.add('develop');
      thumb.addEventListener('animationend', () => thumb.classList.remove('develop'), { once: true });
    };
  }

  let selected = $derived(new Set(store.selection));
  let tooMany = $derived(tooManyText(store.slides.length));
</script>

{#if tooMany}
  <p class="warning limit" role="status">{tooMany}</p>
{/if}

<ol bind:this={list} class="list">
  {#each store.slides as slide, i (slide.id)}
    {@const layout = store.layouts[i]!}
    {@const isSelected = selected.has(slide.id)}
    <li
      class="row"
      class:selected={isSelected}
      class:pair-target={pairTarget === slide.id}
      data-id={slide.id}
      animate:rowMove={{ instant: drop.settled }}
      in:rowIn={{ still: arrivesByAir(slide) }}
      out:rowOut={{ instant: drop.settled, before: before.get(slide.id) }}
    >
      <button class="handle ghost icon-button" aria-label="Drag to reorder slide {i + 1}">
        <Icon name="grip" />
      </button>
      <button class="main" aria-pressed={isSelected} onclick={() => store.toggleSelected(slide.id)} {@attach tick}>
        <span
          class="thumb"
          style:view-transition-name={i === store.current ? 'slide-hero' : undefined}
          {@attach develop(slidePhotos(slide))}
        ><SlideCanvas {layout} label="Slide {i + 1}" /></span>
        <span class="text">
          <span class="title">
            <span class="number tabular">{slideNumber(i)}</span>
            <span class="name">{slidePhotos(slide).map((p) => store.nameOf(p.id)).join(' + ')}</span>
            {#if i === 0}<span class="badge">Cover</span>{/if}
          </span>
          <span class="note" class:warn={layout.warnings.length > 0}>{slideNote(slide, layout)}</span>
        </span>
        {#if pairTarget === slide.id}
          <span class="pair-chip" aria-hidden="true">Pair</span>
        {:else}
          <span class="check" aria-hidden="true">
            {#if isSelected}<Icon name="check" size={16} />{/if}
          </span>
        {/if}
      </button>
    </li>
  {/each}
</ol>

<!-- The count, quietly at the end of the list; the preview shows "2 of 5" on each slide. -->
<p class="count muted tabular">{slideCount(store.slides.length)}</p>

<style>
  .limit {
    margin: 0 16px 8px;
  }
  /* Leaving rows are pinned with position: absolute while they fade (Svelte does this for animate:). */
  .count {
    margin: 12px 0 0;
    text-align: center;
    font-size: 13px;
  }
  .list {
    position: relative;
    list-style: none;
    margin: 0;
    padding: 0 8px;
    display: grid;
    gap: 2px;
  }
  .row {
    display: flex;
    align-items: center;
    border-radius: 12px;
  }
  .row {
    position: relative;
    transition: background-color 0.15s ease;
  }
  .row.selected {
    background: var(--fill);
  }
  .row.pair-target {
    background: var(--fill-strong);
  }
  /* The drop target's outline fades on a layer of its own, so it costs no repaint of the row. */
  .row::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: inset 0 0 0 2px var(--accent);
    opacity: 0;
    transition: opacity 120ms var(--ease-out);
    pointer-events: none;
  }
  .row.pair-target::after {
    opacity: 1;
  }
  /* Pops in under the finger as a drop target is found; goes at once when it's lost. */
  .pair-chip {
    transition:
      opacity 140ms var(--ease-out),
      scale 140ms var(--ease-out);
    @starting-style {
      opacity: 0;
    }
    @media (prefers-reduced-motion: no-preference) {
      @starting-style {
        scale: 0.9;
      }
    }
    flex: none;
    padding: 2px 10px;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 13px;
    font-weight: 600;
  }
  .handle {
    flex: none;
    color: var(--muted);
    cursor: grab;
    touch-action: none;
  }
  /* The row is the surface (its background, its hover, its press); this button only fills it. */
  .main {
    position: relative;
    border: none;
    border-radius: 0;
    background: none;
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 8px 8px 0;
    text-align: left;
  }
  .main:active {
    transform: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .row:not(.selected):has(> .main:hover) {
      background: var(--fill);
    }
  }
  /* A whole row is the button: it answers the finger as it lands, not when the tap ends. */
  .row:has(> .main:active) {
    background: var(--fill-strong);
    transition-duration: 0s;
  }
  .thumb {
    flex: none;
    width: 54px;
    border-radius: 2px;
    overflow: hidden;
    box-shadow: var(--print-shadow);
  }
  .thumb:global(.develop) :global(canvas) {
    animation: develop 1100ms ease-out backwards;
  }
  @keyframes develop {
    from {
      opacity: 0;
      filter: saturate(0) contrast(0.5) brightness(1.2);
    }
    40% {
      opacity: 1;
    }
  }
  .text {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
  }
  .title {
    display: flex;
    align-items: first baseline;
    gap: 8px;
    min-width: 0;
  }
  .number {
    flex: none;
    color: var(--muted);
    font-size: 14px;
  }
  /* File names are often one long unbroken word that differ only at the end: show two lines. */
  .name {
    min-width: 0;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .badge {
    flex: none;
    font-size: 12px;
    font-weight: 500;
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--fill-strong);
  }
  .note {
    font-size: 14px;
    color: var(--muted);
  }
  .note.warn {
    color: var(--warn);
  }
  .check {
    flex: none;
    width: 24px;
    height: 24px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: 1.5px solid var(--fill-strong);
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }
  .selected .check {
    background: var(--index);
    border-color: var(--index);
    color: var(--on-index);
  }
  /* Only on the way in: deselecting stays instant. */
  .check :global(svg) {
    transition:
      opacity 150ms var(--ease-out),
      scale 150ms var(--ease-out);
    @starting-style {
      opacity: 0;
    }
    @media (prefers-reduced-motion: no-preference) {
      @starting-style {
        scale: 0.6;
      }
    }
  }
  :global(.ghost-row) {
    opacity: 0.4;
  }
</style>
