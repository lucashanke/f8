<script lang="ts">
  import Sortable from 'sortablejs';
  import { store } from '../lib/app-store';
  import { slideNote, slideNumber, tooManyText } from '../lib/describe';
  import { slidePhotos } from '../lib/layout/layout';
  import Icon from './Icon.svelte';
  import SlideCanvas from './SlideCanvas.svelte';

  let list: HTMLOListElement;

  $effect(() => {
    const sortable = Sortable.create(list, {
      handle: '.handle',
      forceFallback: true,
      animation: 150,
      ghostClass: 'ghost-row',
      onEnd({ item, from, oldIndex, newIndex }) {
        if (oldIndex === undefined || newIndex === undefined || oldIndex === newIndex) return;
        // Put the DOM back where Svelte left it, then let state drive the reorder.
        from.insertBefore(item, from.children[oldIndex > newIndex ? oldIndex + 1 : oldIndex] ?? null);
        store.move(oldIndex, newIndex);
      },
    });
    return () => sortable.destroy();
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
    <li class="row" class:selected={isSelected}>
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
        <span class="check" aria-hidden="true">
          {#if isSelected}<Icon name="check" size={16} />{/if}
        </span>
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
  }
  .row {
    display: flex;
    align-items: center;
    border-radius: 12px;
  }
  .row.selected {
    background: var(--fill);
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
    padding: 6px 8px 6px 0;
    text-align: left;
  }
  .main:active {
    transform: none;
  }
  .thumb {
    flex: none;
    width: 54px;
    border-radius: 3px;
    overflow: hidden;
    box-shadow: 0 0 0 1px var(--border);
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
    padding: 1px 6px;
    border-radius: 6px;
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
