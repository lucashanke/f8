<script lang="ts">
  import { DATASETS, type Dataset } from './fixtures';

  let { current }: { current: Dataset | null } = $props();

  const LABELS: Record<Dataset, string> = {
    demo: 'Demo',
    worst: 'Worst case',
    empty: 'Empty',
    one: 'One',
    many: '120',
  };

  /** A fresh page per dataset: the store only ever grows from picks. */
  function pick(dataset: Dataset) {
    const url = new URL(location.href);
    url.searchParams.set('data', dataset);
    location.href = url.href;
  }
</script>

<div class="dev-data" role="group" aria-label="Dev data">
  {#each DATASETS as dataset (dataset)}
    <button aria-pressed={current === dataset} onclick={() => pick(dataset)}>{LABELS[dataset]}</button>
  {/each}
</div>

<style>
  /* Dev chrome, not design: top centre, clear of the app's own bottom bar. */
  .dev-data {
    position: fixed;
    top: calc(4px + env(safe-area-inset-top));
    left: 50%;
    translate: -50% 0;
    z-index: 100;
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: 8px;
    background: #ddd;
    font: 11px/1 system-ui, sans-serif;
  }
  button {
    min-height: 0;
    padding: 4px 8px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: #333;
    transition: none;
  }
  button:active {
    transform: none;
  }
  button[aria-pressed='true'] {
    background: #fff;
  }
</style>
