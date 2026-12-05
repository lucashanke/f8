<script lang="ts">
  import { store } from '../lib/app-store';
  import { errorMessage, slideCount } from '../lib/describe';
  import { Exporter } from '../lib/export/exporter.svelte';
  import { ZIP_NAME, downloadBlob, shareFiles, toFiles, zipSlides } from '../lib/export/share';
  import Sheet from './Sheet.svelte';

  let sheet: Sheet;
  const exporter = new Exporter();
  let status = $derived(exporter.status);

  /** First tap: render every slide at full quality in a worker. */
  export function open() {
    sheet.open();
    void exporter.start(store.exportRequest());
  }

  /** Second tap: the share sheet needs a fresh user gesture, which the export's await would have used up. */
  async function share() {
    if (status.kind !== 'ready') return;
    try {
      await shareFiles(toFiles(status.slides));
    } catch (error) {
      store.notice = `Couldn't share: ${errorMessage(error)}`;
    }
  }

  function download() {
    if (status.kind === 'ready') downloadBlob(zipSlides(status.slides), ZIP_NAME);
  }
</script>

<Sheet bind:this={sheet} title="Export" onclose={() => exporter.cancel()}>
  {#snippet action()}
    <button class="ghost" onclick={() => sheet.close()}>{status.kind === 'exporting' ? 'Cancel' : 'Close'}</button>
  {/snippet}

  {#if status.kind === 'exporting'}
    <div class="field" role="status">
      <span class="label tabular">Rendering {Math.min(status.done + 1, status.total)} of {status.total} at full quality…</span>
      <progress max={status.total} value={status.done}></progress>
    </div>
  {:else if status.kind === 'ready'}
    <p class="summary">
      {slideCount(status.slides.length)} ready, {store.frame.width} × {store.frame.height}, sRGB, no location data.
    </p>
    <div class="actions">
      {#if status.shareable}
        <button class="glass primary" onclick={share}>Share {slideCount(status.slides.length)}</button>
      {/if}
      <button class="glass" class:primary={!status.shareable} onclick={download}>Download zip</button>
    </div>
    <p class="hint">
      In Instagram, turn on Settings › Data usage and media quality › Upload at highest quality, or it recompresses your
      slides.
    </p>
  {:else if status.kind === 'failed'}
    <p class="warning" role="alert">Export failed: {status.message}</p>
  {/if}
</Sheet>

<style>
  progress {
    width: 100%;
    height: 6px;
    accent-color: var(--accent);
  }
  .summary,
  .hint {
    margin: 0;
  }
  .actions {
    display: grid;
    gap: 8px;
  }
</style>
