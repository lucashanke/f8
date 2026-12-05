<script lang="ts">
  import { store } from '../lib/app-store';
  import { flushSync } from 'svelte';
  import { flyPhotos } from '../lib/flight';
  import { viewTransition } from '../lib/motion';
  import Icon from './Icon.svelte';

  /** Mark the row as the one shown first, so the transition morphs it (not the last slide previewed). */
  function preview(index: number) {
    store.current = index;
    flushSync();
    viewTransition(() => store.openPreview(index));
  }

  let indices = $derived(store.selectedIndices);
  let index = $derived(indices.length === 1 ? indices[0] : undefined);
  let slide = $derived(index === undefined ? undefined : store.slides[index]);
</script>

<div class="selection" role="toolbar" aria-label="Selected slides">
  <button class="ghost icon-button" aria-label="Clear selection" onclick={() => store.clearSelection()}>
    <Icon name="close" />
  </button>
  <span class="count tabular">{#if indices.length > 1}{indices.length} selected{/if}</span>
  {#if indices.length === 2}
    <button class="primary" onclick={() => flyPhotos(store, () => store.pairSelected())}>Pair</button>
  {/if}
  {#if index !== undefined && slide}
    <button class="ghost preview" onclick={() => preview(index)}>
      <Icon name="eye" />
      <span class="preview-label">Preview</span>
    </button>
    {#if slide.kind === 'pair'}
      <button class="ghost icon-button" aria-label="Swap the photos" onclick={() => flyPhotos(store, () => store.swap(index))}>
        <Icon name="swap" />
      </button>
      <button class="ghost icon-button" aria-label="Unpair" onclick={() => flyPhotos(store, () => store.unpair(index))}>
        <Icon name="unpair" />
      </button>
    {/if}
  {/if}
  <button class="ghost icon-button danger" aria-label="Remove" onclick={() => store.remove(store.selection)}>
    <Icon name="trash" />
  </button>
</div>

<style>
  .selection {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 6px;
    overflow-x: auto;
  }
  .count {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    color: var(--muted);
    font-size: 14px;
  }
  /* Flat controls on the glass capsule: glass on glass doubles every rim and shadow. */
  button {
    flex: none;
  }
  .primary {
    font-weight: 600;
  }
  .preview {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0 16px 0 12px;
  }
  /* A 320 px phone with a pair selected has room for five 44 px buttons and no labels. */
  @media (max-width: 359px) {
    .preview {
      width: var(--tap);
      padding: 0;
      justify-content: center;
    }
    .preview-label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
