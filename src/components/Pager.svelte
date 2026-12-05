<script lang="ts">
  import { flushSync, untrack } from 'svelte';
  import { store } from '../lib/app-store';
  import { slideNote, tooManyText } from '../lib/describe';
  import { slidePhotos } from '../lib/layout/layout';
  import { tick } from '../lib/haptics';
  import { flyPhotos } from '../lib/flight';
  import { prefersReducedMotion, printIn, recordStanding, rowMove, rowOut } from '../lib/motion';
  import { sheetDrag } from '../lib/sheet-drag';
  import type { Photo, Placement, Slide, SlideLayout } from '../lib/layout/types';
  import Icon from './Icon.svelte';
  import CropHandle from './CropHandle.svelte';
  import SlideCanvas from './SlideCanvas.svelte';

  let pager: HTMLElement;
  let track: HTMLDivElement;
  let sheet: HTMLDivElement;
  /** The slide's width in CSS px: as wide as the page, unless the height runs out first. */
  let frameWidth = $state(0);

  /*
   * The slide takes what the contact sheet's smallest prints leave it, and is
   * usually limited by the screen's width first (every iPhone held upright):
   * the height to spare then goes to the contact sheet, whose prints grow into it.
   * That needs the slide's size before layout: measure what's left once the
   * notes and the smallest sheet are placed, and fit the frame's ratio to it.
   */
  $effect(() => {
    const ratio = store.frame.width / store.frame.height;
    // Re-measure when the first page (whose notes are observed) is replaced.
    void store.slides[0]?.id;
    const fit = () => {
      const notes = track.querySelector<HTMLElement>('.info')?.offsetHeight ?? 0;
      const stagePad = 8;
      const sidePad = matchMedia('(max-width: 599px)').matches ? 0 : 32;
      const sheetMin = parseFloat(getComputedStyle(sheet).minHeight) || 0;
      const height = pager.clientHeight - sheetMin - parseFloat(getComputedStyle(track).paddingTop) - notes - stagePad;
      frameWidth = Math.max(0, Math.min(track.clientWidth - sidePad, height * ratio, 560));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(pager);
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

  /** What a drop would do now: the print it would pair with, or where it would go (sheet px). */
  let pairTarget = $state<string | null>(null);
  let caret = $state<number | null>(null);
  /** Photos being paired on the sheet right now: the print they come up in pops in. */
  let merging: ReadonlySet<string> = new Set();

  /** Bring the slide holding this photo on show, wherever a change put it. */
  function showSlideWith(photoId: string) {
    const index = store.slides.findIndex((s) => slidePhotos(s).some((p) => p.id === photoId));
    if (index < 0) return;
    store.current = index;
    flushSync();
    go(index, 'instant');
  }

  /**
   * A print dropped on another: the new pair pops up on the sheet and comes on
   * show, its photos flying together on the slide. Returns the pair's id.
   */
  function pairOnSheet(id: string, ontoId: string): string | undefined {
    const dragged = store.slides[store.indexById.get(id) ?? -1];
    const onto = store.slides[store.indexById.get(ontoId) ?? -1];
    if (!dragged || !onto) return;
    const photoId = slidePhotos(onto)[0]!.id;
    merging = new Set([dragged, onto].flatMap(slidePhotos).map((p) => p.id));
    try {
      flyPhotos(store, () => {
        store.pairOnto(id, ontoId);
        showSlideWith(photoId);
      });
    } finally {
      merging = new Set();
    }
    return store.slides[store.current]?.id;
  }

  /** A print moved along the sheet: stay on the slide you were looking at. */
  function moveOnSheet(from: number, to: number) {
    const shown = store.slides[store.current];
    store.move(from, to);
    if (shown) showSlideWith(slidePhotos(shown)[0]!.id);
  }

  /** Where each print stood before the latest change, for rowOut to pin leaving prints. */
  const before = new Map<string, DOMRect>();
  $effect.pre(() => {
    void store.slides;
    untrack(() => recordStanding(sheet, before));
  });

  /** Where the index mark points: the top centre of the current print, in the sheet's own coordinates. */
  let mark = $state<{ x: number; y: number } | null>(null);
  /** The mark lands without a glide the first time, and glides from print to print after that. */
  let markSettled = $state(false);

  // Keep the slide on show in the middle of the contact sheet, when it runs wider than the
  // screen, and the index mark over it. Both open already in place; after that they glide.
  let sheetPlaced = false;
  $effect(() => {
    // By id: a print on its way out is still in the sheet, so counting would land one off.
    const id = store.slides[store.current]?.id;
    const exposure = sheet.querySelector<HTMLElement>(`.exposure[data-id="${id}"]`);
    if (!exposure) return;
    const left = exposure.offsetLeft - (sheet.clientWidth - exposure.offsetWidth) / 2;
    sheet.scrollTo({ left, behavior: sheetPlaced && !prefersReducedMotion() ? 'smooth' : 'instant' });
    sheetPlaced = true;

    const print = exposure.querySelector<HTMLElement>('.print')!;
    const place = () => {
      mark = { x: exposure.offsetLeft + print.offsetLeft + print.offsetWidth / 2, y: exposure.offsetTop + print.offsetTop };
    };
    place();
    // Prints grow and shrink with the sheet's height (a rotation, the notes changing).
    const observer = new ResizeObserver(place);
    observer.observe(print);
    return () => observer.disconnect();
  });

  $effect(() => {
    if (!mark || markSettled) return;
    const frame = requestAnimationFrame(() => (markSettled = true));
    return () => cancelAnimationFrame(frame);
  });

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
          ▼         contact sheet: every slide as a small print, the logo's
       ▯  ▯  ▯  ▯   index mark over the one on show; it takes the spare height
       1  2  3  4
-->
<section
  class="pager"
  aria-roledescription="carousel"
  aria-label="Carousel preview"
  bind:this={pager}
  style:--frame-width="{frameWidth}px"
  style:--ratio={store.frame.width / store.frame.height}
>
  <div class="track" bind:this={track} onscroll={onScroll}>
    {#each store.slides as s, i (s.id)}
      {@const layout = store.layouts[i]!}
      <div class="page" aria-roledescription="slide" aria-label="{i + 1} of {store.slides.length}">
        <div class="stage">
          <div
            class="frame"
            data-flight-root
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
        </div>
      </div>
    {/each}
  </div>

  <!-- Hold a print to drag it: onto another to pair them, or between two to move it. -->
  <div
    class="sheet"
    role="tablist"
    aria-label="Slides"
    bind:this={sheet}
    {@attach sheetDrag({
      holdMs: 250,
      canPair: (id, ontoId) => store.canPair(id, ontoId),
      show: (target) => ({ pair: pairTarget, caret } = target),
      pair: pairOnSheet,
      move: moveOnSheet,
    })}
  >
    {#each store.slides as s, i (s.id)}
      <!-- Prints come and go like the list's rows (a pair, an unpair, a removal), and the rest close up. -->
      <button
        class="exposure"
        class:pair-target={pairTarget === s.id}
        data-id={s.id}
        animate:rowMove
        in:printIn={{ pop: slidePhotos(s).some((p) => merging.has(p.id)) }}
        out:rowOut={{ before: before.get(s.id) }}
        role="tab"
        aria-selected={i === store.current}
        aria-label="Slide {i + 1}"
        onclick={() => go(i)}
        {@attach tick}
      >
        <span class="print">
          <SlideCanvas layout={store.layouts[i]!} label="Slide {i + 1}" flies={false} />
        </span>
        <span class="number tabular">{i + 1}</span>
      </button>
    {/each}
    {#if caret !== null}
      <!-- Where the dragged print would go. -->
      <span class="caret" style:translate="{caret}px 0"></span>
    {/if}
    {#if mark}
      <!-- The logo's index mark, pointing at the slide on show as it points at the 8. -->
      <svg
        class="index"
        class:settled={markSettled}
        viewBox="0 0 34 29.4"
        aria-hidden="true"
        style:translate="{mark.x}px {mark.y}px"
      >
        <path d="M0 0H34L17 29.4Z" />
      </svg>
    {/if}
  </div>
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
  /* As tall as the slide and its notes: the contact sheet below takes the rest. */
  .track {
    flex: none;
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
  /*
   * The contact sheet: a print of every slide, as wide as the frame's ratio.
   * It takes the height the slide leaves, its prints growing into it up to 48 px
   * and sitting in the middle of whatever's left. It never asks for more than
   * 52 px, so a 3:4 slide still fills a 393 pt iPhone Pro edge to edge; frame
   * numbers join once there's room. Past the screen's width it scrolls, keeping
   * the slide on show in the middle.
   */
  .sheet {
    position: relative;
    flex: 1;
    min-height: 52px;
    container-type: size;
    display: flex;
    align-items: center;
    justify-content: safe center;
    gap: 6px;
    padding: 2px 16px 6px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
  }
  .sheet::-webkit-scrollbar {
    display: none;
  }
  .exposure {
    /* The print, less the room above it for the index mark. */
    --print-height: clamp(30px, calc(100cqh - 13px), 48px);
    position: relative;
    flex: none;
    min-width: var(--tap);
    min-height: 0;
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 13px 6px 0;
    border: none;
    border-radius: 4px;
    background: none;
    /*
     * The press scales with `scale`, leaving `transform` to Svelte, which pins a
     * leaving print with it: a transition there would slide the pin into place.
     */
    transition: scale 160ms var(--ease-out);
  }
  .exposure:active {
    transform: none;
  }
  @media (prefers-reduced-motion: no-preference) {
    .exposure:active {
      scale: 0.97;
    }
  }
  .print {
    position: relative;
    width: calc(var(--print-height) * var(--ratio));
    border-radius: 2px;
    box-shadow: var(--print-shadow);
  }
  /* The print a drop would pair with: outlined like the list's row, on a layer of its own. */
  .print::after {
    content: '';
    position: absolute;
    inset: -3px;
    border-radius: 4px;
    box-shadow: 0 0 0 2px var(--accent);
    opacity: 0;
    transition: opacity 120ms var(--ease-out);
    pointer-events: none;
  }
  .pair-target .print::after {
    opacity: 1;
  }
  /* Where a moved print would go: a hairline between two prints, drawn in as it's found. */
  .caret {
    position: absolute;
    top: 15px;
    bottom: 6px;
    left: -1px;
    width: 2px;
    border-radius: 1px;
    background: var(--accent);
    pointer-events: none;
    transition: opacity 120ms var(--ease-out);
    @starting-style {
      opacity: 0;
    }
  }
  .print :global(.slide) {
    border-radius: inherit;
    overflow: hidden;
  }
  /*
   * One mark for the whole sheet, so it can glide from print to print. Its
   * origin is the tip, sat on the print's top centre; translate puts it there.
   * A transition, not keyframes: a swipe through several slides retargets it.
   */
  .index {
    position: absolute;
    top: 0;
    left: 0;
    width: 12px;
    height: 10.4px;
    margin: -13px 0 0 -6px;
    fill: var(--index);
    pointer-events: none;
  }
  @media (prefers-reduced-motion: no-preference) {
    .index.settled {
      transition: translate 240ms var(--ease-out);
    }
  }
  .number {
    display: none;
    font-size: 12px;
    line-height: 14px;
    color: var(--muted);
  }
  @container (min-height: 76px) {
    .exposure {
      --print-height: clamp(30px, calc(100cqh - 33px), 48px);
    }
    .number {
      display: block;
    }
  }
  .exposure[aria-selected='true'] .number {
    color: var(--text);
    font-weight: 600;
  }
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
      flex: 1;
      grid-template-rows: minmax(0, 1fr);
    }
    .sheet {
      flex: none;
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
