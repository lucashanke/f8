<script lang="ts">
  import { store } from '../lib/app-store';
  import Icon from './Icon.svelte';

  let indices = $derived(store.selectedIndices);
  let index = $derived(indices.length === 1 ? indices[0] : undefined);
  let slide = $derived(index === undefined ? undefined : store.slides[index]);
</script>

<div class="selection" role="toolbar" aria-label="Selected slides">
  <button class="ghost icon-button" aria-label="Clear selection" onclick={() => store.clearSelection()}>
    <Icon name="close" />
  </button>
  <span class="count tabular">{indices.length} selected</span>
  {#if indices.length === 2}
    <button class="glass primary" onclick={() => store.pairSelected()}>Pair</button>
  {/if}
  {#if index !== undefined && slide}
    <button class="glass" onclick={() => store.openPreview(index)}>Preview</button>
    {#if slide.kind === 'pair'}
      <button class="glass" onclick={() => store.swap(index)}>Swap</button>
      <button class="glass" onclick={() => store.unpair(index)}>Unpair</button>
    {/if}
  {/if}
  <button class="glass danger" onclick={() => store.remove(store.selection)}>Remove</button>
</div>

<style>
  .selection {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    overflow-x: auto;
  }
  .count {
    flex: 1;
    white-space: nowrap;
    color: var(--muted);
    font-size: 14px;
  }
  button {
    flex: none;
  }
</style>
