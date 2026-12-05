<script lang="ts">
  import { store } from '../lib/app-store';
  import { GRID_TILE_RATIO, gridTrim } from '../lib/grid';
  import SlideCanvas from './SlideCanvas.svelte';

  const PLACEHOLDERS = 8;

  let cover = $derived(store.layouts[0]);
  let trim = $derived(gridTrim(store.frame.width, store.frame.height));
  /** The cover is drawn wider than the tile and centred, exactly as the grid crops it. */
  let coverWidth = $derived((store.frame.width / (store.frame.width - 2 * trim.x)) * 100);
  let visibleBorder = $derived(Math.max(0, Math.round(store.frame.border - trim.x)));
</script>

<section>
  <div class="grid" aria-label="Profile grid preview" style:--tile-ratio={GRID_TILE_RATIO}>
    <div class="tile cover">
      {#if cover}
        <div class="cover-inner" style:width="{coverWidth}%">
          <SlideCanvas layout={cover} label="Cover on the profile grid" />
        </div>
      {/if}
    </div>
    {#each { length: PLACEHOLDERS }, i (i)}
      <div class="tile placeholder" aria-hidden="true"></div>
    {/each}
  </div>

  <div class="column">
    <p class="muted">Your profile only shows the first slide of a carousel, as a 3:4 tile.</p>
    {#if trim.x > 0}
      <p class="warning">
        The grid trims about {Math.round(trim.x)} px from each side of a 4:5 post, so only {visibleBorder} px of
        the {store.frame.border} px border shows on the left and right. Use 3:4 for an even frame on the grid.
      </p>
    {/if}
  </div>
</section>

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 2px;
    max-width: 560px;
    margin: 0 auto;
  }
  .tile {
    aspect-ratio: var(--tile-ratio);
    overflow: hidden;
  }
  .cover {
    display: flex;
    justify-content: center;
  }
  .cover-inner {
    flex: none;
  }
  .placeholder:nth-child(odd) {
    background: var(--fill-strong);
  }
  .column {
    padding-top: 16px;
  }
  .column p {
    margin: 0;
  }
</style>
