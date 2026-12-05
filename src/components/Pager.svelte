<script lang="ts">
  import { untrack } from 'svelte';
  import { store } from '../lib/app-store';
  import { MAX_SLIDES } from '../lib/carousel';
  import { slideNote, tooManyText, warningText } from '../lib/describe';
  import { slidePhotos } from '../lib/layout/layout';
  import { tick } from '../lib/haptics';
  import { flyPhotos } from '../lib/flight';
  import { prefersReducedMotion } from '../lib/motion';
  import type { Photo, Placement, Slide, SlideLayout } from '../lib/layout/types';
  import Icon from './Icon.svelte';
  import CropHandle from './CropHandle.svelte';
  import SlideCanvas from './SlideCanvas.svelte';

  let track: HTMLDivElement;
  /** The slide's width in CSS px: as wide as the page, unless the height runs out first. */
  let frameWidth = $state(0);

  /*
   * The slide row takes only the slide's height, so the notes sit right under it
   * and spare height (a tall phone) collects above the dots rather than around
   * the slide. That needs the slide's size before layout: measure what's left
   * once the notes are placed, and fit the frame's ratio to it.
   */
  $effect(() => {
    const ratio = store.frame.width / store.frame.height;
    // Re-measure when the first page (whose notes are observed) is replaced.
    void store.slides[0]?.id;
    const fit = () => {
      const notes = track.querySelector<HTMLElement>('.info')?.offsetHeight ?? 0;
      const style = getComputedStyle(track);
      const stagePad = 8;
      const sidePad = matchMedia('(max-width: 599px)').matches ? 0 : 32;
      const height = track.clientHeight - parseFloat(style.paddingTop) - notes - stagePad;
      frameWidth = Math.max(0, Math.min(track.clientWidth - sidePad, height * ratio, 560));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(track);
    const notes = track.querySelector('.info');
    if (notes) observer.observe(notes);
    return () => observer.disconnect();
  });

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
  function anchorable(slide: Slide, layout: SlideLayout): { photo: Photo; placement: Placement }[] {
    return slidePhotos(slide).flatMap((photo) => {
      const placement = layout.placements.find((pl) => pl.photoId === photo.id);
      return placement !== undefined && placement.source.height < photo.height ? [{ photo, placement }] : [];
    });
  }

  /** A crop being dragged or gliding to its stop: drawn live, before the store hears of it. */
  let live = $state<{ photoId: string; y: number } | null>(null);

  function shown(layout: SlideLayout): SlideLayout {
    const l = live;
    if (!l || !layout.placements.some((p) => p.photoId === l.photoId)) return layout;
    return {
      ...layout,
      placements: layout.placements.map((p) =>
        p.photoId === l.photoId ? { ...p, source: { ...p.source, y: Math.round(l.y) } } : p,
      ),
    };
  }

  /** A pair laid out left and right rather than one above the other. */
  function sideBySide(layout: SlideLayout): boolean {
    const [a, b] = layout.placements;
    return a !== undefined && b !== undefined && a.dest.x !== b.dest.x;
  }

  function anchorLabel(slide: Slide, photoId: string): string {
    if (slide.kind !== 'pair') return 'Crop';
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
<section class="pager" aria-roledescription="carousel" aria-label="Carousel preview" style:--frame-width="{frameWidth}px">
  <div class="track" bind:this={track} onscroll={onScroll}>
    {#each store.slides as s, i (s.id)}
      {@const layout = store.layouts[i]!}
      <div class="page" aria-roledescription="slide" aria-label="{i + 1} of {store.slides.length}">
        <div class="stage">
          <div
            class="frame"
            data-flight-root
            style:--ratio={store.frame.width / store.frame.height}
            style:view-transition-name={i === store.current ? 'slide-hero' : undefined}
          >
            <!-- Only the slides in and beside view are drawn and get controls: each glass button is a blurred layer a swipe composites. -->
            {#if Math.abs(i - store.current) <= 1}
              <SlideCanvas layout={shown(layout)} label="Slide {i + 1}" />
              {#each anchorable(s, layout) as { photo, placement } (photo.id)}
                <CropHandle
                  photoId={photo.id}
                  anchor={photo.anchor}
                  dest={placement.dest}
                  slideWidth={layout.width}
                  slideHeight={layout.height}
                  sourceY={placement.source.y}
                  sourceHeight={placement.source.height}
                  travel={photo.height - placement.source.height}
                  label={anchorLabel(s, photo.id)}
                  onlive={(y) => (live = y === null ? null : { photoId: photo.id, y })}
                />
              {/each}
              <div class="photo-actions">
                {#if s.kind === 'pair'}
                  <button class="glass icon-button" aria-label="Swap the photos on slide {i + 1}" onclick={() => flyPhotos(store, () => store.swap(i))} {@attach tick}>
                    <Icon name={sideBySide(layout) ? 'swap-sideways' : 'swap'} />
                  </button>
                  <button class="glass icon-button" aria-label="Unpair slide {i + 1}" onclick={() => flyPhotos(store, () => store.unpair(i))} {@attach tick}>
                    <Icon name={sideBySide(layout) ? 'unpair-sideways' : 'unpair'} />
                  </button>
                {/if}
                <button class="glass icon-button remove" aria-label="Remove slide {i + 1}" onclick={() => store.remove([s.id])} {@attach tick}>
                  <Icon name="trash" />
                </button>
              </div>
            {:else}
              <div class="placeholder" style:aspect-ratio="{store.frame.width} / {store.frame.height}"></div>
            {/if}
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
    grid-template-rows: auto auto;
    align-content: start;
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
  }
  .frame {
    position: relative;
    width: var(--frame-width);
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
    .stage {
      container-type: size;
    }
    .frame {
      width: min(100cqw, 100cqh * var(--ratio), 560px);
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
    /* In the slide's corner, the same place on every slide, wherever the photos sit. */
    bottom: 12px;
    right: 12px;
    display: flex;
    gap: 8px;
  }
  .remove {
    color: var(--danger);
  }
</style>
