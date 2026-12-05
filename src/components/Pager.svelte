<script lang="ts">
  import { untrack } from 'svelte';
  import { store } from '../lib/app-store';
  import { slideNote, warningText } from '../lib/describe';
  import { slidePhotos } from '../lib/layout/layout';
  import type { Anchor } from '../lib/layout/types';
  import Segmented from './Segmented.svelte';
  import SlideCanvas from './SlideCanvas.svelte';

  const ANCHORS: { value: Anchor; label: string }[] = [
    { value: 'top', label: 'Top' },
    { value: 'center', label: 'Centre' },
    { value: 'bottom', label: 'Bottom' },
  ];

  let track: HTMLDivElement;

  function go(index: number, behavior: ScrollBehavior = 'smooth') {
    track.scrollTo({ left: index * track.clientWidth, behavior });
  }

  // Open on the slide chosen elsewhere (e.g. "Preview" in the list); after that, scrolling drives `current`.
  $effect(() => go(untrack(() => store.current), 'instant'));

  function onScroll() {
    const index = Math.round(track.scrollLeft / track.clientWidth);
    if (index !== store.current) store.current = index;
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowRight') go(Math.min(store.current + 1, store.slides.length - 1));
    if (event.key === 'ArrowLeft') go(Math.max(store.current - 1, 0));
  }

  let slide = $derived(store.slides[store.current]);
  let layout = $derived(store.layouts[store.current]);

  /** Photos whose height is being cropped, so the anchor decides what's kept. */
  let anchorable = $derived(
    slide && layout
      ? slidePhotos(slide).filter((p) => {
          const placement = layout.placements.find((pl) => pl.photoId === p.id);
          return placement !== undefined && placement.source.height < p.height;
        })
      : [],
  );

  function anchorLabel(photoId: string): string {
    if (slide?.kind !== 'pair') return 'Keep when cropping';
    return slide.photos[0].id === photoId ? 'Top photo' : 'Bottom photo';
  }
</script>

<svelte:window onkeydown={onKeydown} />

<section class="pager" aria-roledescription="carousel" aria-label="Carousel preview">
  <div class="track" bind:this={track} onscroll={onScroll}>
    {#each store.slides as s, i (s.id)}
      <div class="page" aria-roledescription="slide" aria-label="{i + 1} of {store.slides.length}">
        <div class="frame">
          {#if Math.abs(i - store.current) <= 1}
            <SlideCanvas layout={store.layouts[i]!} label="Slide {i + 1}" />
          {:else}
            <div class="placeholder" style:aspect-ratio="{store.frame.width} / {store.frame.height}"></div>
          {/if}
        </div>
      </div>
    {/each}
  </div>

  <div class="dots" role="tablist" aria-label="Slides">
    {#each store.slides as _, i (i)}
      <button
        class="dot"
        role="tab"
        aria-selected={i === store.current}
        aria-label="Slide {i + 1}"
        onclick={() => go(i)}
      ></button>
    {/each}
  </div>

  {#if slide && layout}
    <div class="column">
      <p class="position">
        <span class="tabular">{store.current + 1} of {store.slides.length}</span>
        <span class="muted">· {slideNote(slide, layout)}</span>
      </p>

      {#each layout.warnings as warning, w (w)}
        <p class="warning">{warningText(warning, store.nameOf)}</p>
      {/each}

      {#each anchorable as photo (photo.id)}
        <div class="field">
          <span class="label">{anchorLabel(photo.id)}</span>
          <Segmented
            options={ANCHORS}
            value={photo.anchor}
            label={anchorLabel(photo.id)}
            onselect={(anchor) => store.setAnchor(photo.id, anchor)}
          />
        </div>
      {/each}

      <div class="slide-actions">
        {#if slide.kind === 'pair'}
          <button onclick={() => store.swap(store.current)}>Swap</button>
          <button onclick={() => store.unpair(store.current)}>Unpair</button>
        {/if}
        <button class="danger" onclick={() => store.remove([slide.id])}>Remove</button>
      </div>
    </div>
  {/if}
</section>

<style>
  .track {
    padding-top: 8px;
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
  }
  .track::-webkit-scrollbar {
    display: none;
  }
  .page {
    flex: 0 0 100%;
    scroll-snap-align: center;
    scroll-snap-stop: always;
    display: grid;
    place-items: center;
    padding: 0 16px;
  }
  .frame {
    width: min(100%, 60dvh * 0.75, 560px);
    box-shadow: 0 0 0 1px var(--border), 0 8px 24px rgb(0 0 0 / 0.08);
  }
  .dots {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    padding: 4px 16px;
  }
  .dot {
    min-height: 0;
    width: 20px;
    height: 24px;
    padding: 0;
    border: none;
    background: transparent;
    position: relative;
  }
  .dot::after {
    content: '';
    position: absolute;
    inset: 9px 7px;
    border-radius: 50%;
    background: var(--fill-strong);
  }
  .dot[aria-selected='true']::after {
    background: var(--accent);
  }
  .position {
    margin: 0;
  }
  .slide-actions {
    display: flex;
    gap: 8px;
  }
</style>
