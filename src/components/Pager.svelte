<script lang="ts">
  import { untrack } from 'svelte';
  import { store } from '../lib/app-store';
  import { MAX_SLIDES } from '../lib/carousel';
  import { slideNote, tooManyText, warningText } from '../lib/describe';
  import { slidePhotos } from '../lib/layout/layout';
  import { prefersReducedMotion } from '../lib/motion';
  import type { Anchor, Photo, Slide, SlideLayout } from '../lib/layout/types';
  import Icon from './Icon.svelte';
  import Segmented from './Segmented.svelte';
  import SlideCanvas from './SlideCanvas.svelte';

  const ANCHORS: { value: Anchor; label: string }[] = [
    { value: 'top', label: 'Top' },
    { value: 'center', label: 'Centre' },
    { value: 'bottom', label: 'Bottom' },
  ];

  let track: HTMLDivElement;

  /** A tap on a dot glides there; keys and reduced motion jump. */
  function go(index: number, behavior: ScrollBehavior = prefersReducedMotion() ? 'instant' : 'smooth') {
    track.scrollTo({ left: index * track.clientWidth, behavior });
  }

  // Open on the slide chosen elsewhere (e.g. "Preview" in the list); after that, scrolling drives `current`.
  $effect(() => go(untrack(() => store.current), 'instant'));

  function onScroll() {
    const index = Math.round(track.scrollLeft / track.clientWidth);
    if (index !== store.current) store.current = index;
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowRight') go(Math.min(store.current + 1, store.slides.length - 1), 'instant');
    if (event.key === 'ArrowLeft') go(Math.max(store.current - 1, 0), 'instant');
  }

  let tooMany = $derived(tooManyText(store.slides.length));

  /** Photos whose height is being cropped, so the anchor decides what's kept. */
  function anchorable(slide: Slide, layout: SlideLayout): Photo[] {
    return slidePhotos(slide).filter((p) => {
      const placement = layout.placements.find((pl) => pl.photoId === p.id);
      return placement !== undefined && placement.source.height < p.height;
    });
  }

  /**
   * The bottom-right corner of the photos, as insets from the slide's edges, so the
   * buttons sit on a photo even when a banded pair leaves wide border below it.
   */
  function photoCorner(layout: SlideLayout | undefined): { right: string; bottom: string } {
    if (!layout || layout.placements.length === 0) return { right: '0%', bottom: '0%' };
    const right = Math.max(...layout.placements.map((p) => p.dest.x + p.dest.width));
    const bottom = Math.max(...layout.placements.map((p) => p.dest.y + p.dest.height));
    return {
      right: `${((layout.width - right) / layout.width) * 100}%`,
      bottom: `${((layout.height - bottom) / layout.height) * 100}%`,
    };
  }

  function anchorLabel(slide: Slide, photoId: string): string {
    if (slide.kind !== 'pair') return 'Keep when cropping';
    return slide.photos[0].id === photoId ? 'Top photo' : 'Bottom photo';
  }
</script>

<svelte:window onkeydown={onKeydown} />

<!--
  Each page holds its slide and its notes, and swipes as one. The pages share
  their rows (subgrid), so the notes row is as tall as the tallest page's notes:
  every slide is the same size, and nothing resizes while a swipe is under way.

    ┌ track ─────────────────────────────┐
    │ [ slide 1 ] [ slide 2 ] [ slide 3 ] │  1fr
    │  notes 1     notes 2     notes 3    │  auto (tallest)
    └────────────────────────────────────┘
            • ● • •                          dots
-->
<section class="pager" aria-roledescription="carousel" aria-label="Carousel preview">
  <div class="track" bind:this={track} onscroll={onScroll}>
    {#each store.slides as s, i (s.id)}
      {@const layout = store.layouts[i]!}
      {@const corner = photoCorner(layout)}
      <div class="page" aria-roledescription="slide" aria-label="{i + 1} of {store.slides.length}">
        <div class="stage">
          <div
            class="frame"
            style:--ratio={store.frame.width / store.frame.height}
            style:--photo-right={corner.right}
            style:--photo-bottom={corner.bottom}
          >
            {#if Math.abs(i - store.current) <= 1}
              <SlideCanvas {layout} label="Slide {i + 1}" />
            {:else}
              <div class="placeholder" style:aspect-ratio="{store.frame.width} / {store.frame.height}"></div>
            {/if}
            <div class="photo-actions">
              {#if s.kind === 'pair'}
                <button class="glass icon-button" aria-label="Swap the photos on slide {i + 1}" onclick={() => store.swap(i)}>
                  <Icon name="swap" />
                </button>
                <button class="glass icon-button" aria-label="Unpair slide {i + 1}" onclick={() => store.unpair(i)}>
                  <Icon name="unpair" />
                </button>
              {/if}
              <button class="glass icon-button remove" aria-label="Remove slide {i + 1}" onclick={() => store.remove([s.id])}>
                <Icon name="trash" />
              </button>
            </div>
          </div>
        </div>

        <div class="column info">
          <p class="position">
            <span class="tabular">{i + 1} of {store.slides.length}</span>
            <span class="muted">{slideNote(s, layout)}</span>
          </p>

          {#if tooMany}
            <p class="warning">{tooMany}</p>
          {/if}

          {#each layout.warnings as warning, w (w)}
            <p class="warning">{warningText(warning, store.nameOf)}</p>
          {/each}

          {#each anchorable(s, layout) as photo (photo.id)}
            <div class="anchor">
              <span class="label">{anchorLabel(s, photo.id)}</span>
              <Segmented
                options={ANCHORS}
                value={photo.anchor}
                label={anchorLabel(s, photo.id)}
                onselect={(anchor) => store.setAnchor(photo.id, anchor)}
                quiet
              />
            </div>
          {/each}
        </div>
      </div>
    {/each}
  </div>

  {#if store.slides.length <= MAX_SLIDES}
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
  {/if}
</section>

<style>
  /*
   * Fills the space between the top and bottom bars without scrolling the page:
   * the notes below take what they need, and the slide shrinks to fit the rest.
   */
  .pager {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .track {
    flex: 1;
    min-height: 0;
    padding-top: 8px;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 100%;
    grid-template-rows: minmax(0, 1fr) auto;
    overflow-x: auto;
    overflow-y: hidden;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
  }
  .track::-webkit-scrollbar {
    display: none;
  }
  .page {
    grid-row: span 2;
    display: grid;
    grid-template-rows: subgrid;
    min-width: 0;
    scroll-snap-align: center;
    scroll-snap-stop: always;
  }
  .stage {
    min-height: 0;
    display: grid;
    place-items: center;
    padding: 0 16px 8px;
    container-type: size;
  }
  .frame {
    position: relative;
    width: min(100cqw, 100cqh * var(--ratio), 560px);
    box-shadow: var(--print-shadow);
  }
  /* On a phone, edge to edge like a post in the Instagram feed, when the height allows. */
  @media (max-width: 599px) {
    .stage {
      padding-inline: 0;
    }
  }
  /* Up to 20 dots on one line: they narrow rather than wrap on a small phone. */
  .dots {
    flex: none;
    display: flex;
    justify-content: center;
    padding: 0 16px 4px;
  }
  .dot {
    flex: 0 1 20px;
    min-width: 0;
    min-height: 0;
    height: 24px;
    padding: 0;
    border: none;
    background: transparent;
    position: relative;
  }
  .dot::after {
    content: '';
    position: absolute;
    inset: 9px auto;
    left: 50%;
    translate: -50% 0;
    width: 6px;
    border-radius: 50%;
    background: var(--fill-strong);
    transition: background-color 0.2s ease;
  }
  .dot[aria-selected='true']::after {
    background: var(--index);
  }
  /* Never more than a third of the screen, so the slide always shows; scrolls inside if it must. */
  /* Never more than a third of the screen, so the slide always shows; scrolls inside if it must. */
  .info {
    width: 100%;
    align-content: start;
    max-height: 33dvh;
    overflow-y: auto;
    padding-top: 4px;
    padding-bottom: 8px;
  }
  /* A phone on its side has no height to spare: the notes go beside the slide instead of under it. */
  @media (orientation: landscape) and (max-height: 500px) {
    .track {
      grid-template-rows: minmax(0, 1fr);
    }
    .page {
      grid-row: auto;
      grid-template: minmax(0, 1fr) / 1fr minmax(0, 340px);
    }
    .info {
      max-height: none;
      padding-top: 8px;
    }
  }
  .position {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    column-gap: 10px;
  }
  .position .tabular {
    font-weight: 600;
  }
  .photo-actions {
    position: absolute;
    /* Inside the corner of the photos, wherever the layout put them. */
    bottom: calc(var(--photo-bottom) + 8px);
    right: calc(var(--photo-right) + 8px);
    display: flex;
    gap: 8px;
  }
  .remove {
    color: var(--danger);
  }
  .anchor {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
</style>
