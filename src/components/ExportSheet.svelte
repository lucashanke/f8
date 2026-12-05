<script lang="ts">
  import { store } from '../lib/app-store';
  import { errorMessage, slideCount } from '../lib/describe';
  import { Exporter } from '../lib/export/exporter.svelte';
  import { ZIP_NAME, canShareFiles, downloadBlob, shareFiles, toFiles, zipSlides } from '../lib/export/share';
  import Sheet from './Sheet.svelte';

  let sheet: Sheet;
  const exporter = new Exporter();
  let status = $derived(exporter.status);
  /** Whether a JPEG can be shared, guessed before the real files exist so the layout is final from the start. */
  let likelyShareable = $state(false);

  /** First tap: render every slide at full quality in a worker. */
  export function open() {
    likelyShareable = canShareFiles([new File([], 'slide.jpg', { type: 'image/jpeg' })]);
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

  let ready = $derived(status.kind === 'ready');
  let total = $derived(status.kind === 'ready' ? status.slides.length : status.kind === 'exporting' ? status.total : 0);
  let done = $derived(status.kind === 'ready' ? total : status.kind === 'exporting' ? status.done : 0);
  let shareable = $derived(status.kind === 'ready' ? status.shareable : likelyShareable);
</script>

<!--
  Rendering and ready share one layout, so the sheet doesn't jump (and move its
  buttons) when the export finishes:

    Rendering 3 of 12…   →   12 slides ready
    ▓▓▓▓░░░░░░░░             ▓▓▓▓▓▓▓▓▓▓▓▓
    [Share] [Download]       [Share] [Download]   (enabled)
-->
<Sheet bind:this={sheet} title="Export" onclose={() => exporter.cancel()}>
  {#snippet action()}
    <!-- Both labels take the same cell, so the button is as wide as the longer one throughout. -->
    <button class="ghost close" onclick={() => sheet.close()}>
      <span class:off={ready}>Cancel</span>
      <span class:off={!ready}>Close</span>
    </button>
  {/snippet}

  {#if status.kind === 'failed'}
    <p class="warning" role="alert">Couldn't export: {status.message}</p>
  {:else}
    <div class="field" role="status">
      <span class="label tabular">
        {ready ? `${slideCount(total)} ready` : `Making slide ${Math.min(done + 1, total)} of ${total}…`}
      </span>
      <progress max={total} value={done}></progress>
    </div>
    <div class="actions">
      {#if shareable}
        <button class="glass primary" onclick={share} disabled={!ready}>Share {slideCount(total)}</button>
      {/if}
      <button class="glass" class:primary={!shareable} onclick={download} disabled={!ready}>Download zip</button>
    </div>
    <p class="hint">
      Full quality, {store.frame.width} × {store.frame.height}, with location data removed. Before you post, turn on
      Upload at highest quality in Instagram (Settings › Data usage and media quality), or it will compress your slides.
    </p>
  {/if}
</Sheet>

<style>
  progress {
    width: 100%;
    height: 6px;
    accent-color: var(--accent);
  }
  .hint {
    margin: 0;
  }
  .actions {
    display: grid;
    gap: 8px;
  }
  .close {
    display: inline-grid;
    /* Safari stretches the grid row to the button's height and pins the label to its top. */
    place-items: center;
  }
  .close > span {
    grid-area: 1 / 1;
  }
  .close > .off {
    visibility: hidden;
  }
</style>
