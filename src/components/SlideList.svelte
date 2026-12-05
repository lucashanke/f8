<script lang="ts">
  import Sortable from 'sortablejs';
  import { store } from '../lib/app-store';
  import { slideNote, slideNumber, tooManyText } from '../lib/describe';
  import { REORDER_EDGES, dropZone } from '../lib/drag';
  import { slidePhotos } from '../lib/layout/layout';
  import Icon from './Icon.svelte';
  import SlideCanvas from './SlideCanvas.svelte';

  let list: HTMLOListElement;
  /** The row the dragged slide would pair with if dropped now. */
  let pairTarget = $state<string | null>(null);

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
      animation: 150,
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
    <li class="row" class:selected={isSelected} class:pair-target={pairTarget === slide.id} data-id={slide.id}>
      <button class="handle ghost icon-button" aria-label="Drag to reorder slide {i + 1}">
        <Icon name="grip" />
      </button>
      <button class="main ghost" aria-pressed={isSelected} onclick={() => store.toggleSelected(slide.id)}>
        <span class="thumb"><SlideCanvas {layout} label="Slide {i + 1}" /></span>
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

<style>
  .limit {
    margin: 0 16px 8px;
  }
  .list {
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
    transition: background-color 0.15s ease;
  }
  .row.selected {
    background: var(--fill);
  }
  .row.pair-target {
    background: var(--fill-strong);
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .pair-chip {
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
  .main {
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
  .thumb {
    flex: none;
    width: 54px;
    border-radius: 2px;
    overflow: hidden;
    box-shadow: var(--print-shadow);
  }
  .text {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
  }
  .title {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }
  .number {
    color: var(--muted);
    font-size: 14px;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
  :global(.ghost-row) {
    opacity: 0.4;
  }
</style>
