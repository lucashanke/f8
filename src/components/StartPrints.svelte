<script lang="ts">
  import { store } from '../lib/app-store';
  import { makePhoto, layoutSlide } from '../lib/layout/layout';
  import type { Slide } from '../lib/layout/types';
  import { prefersReducedMotion } from '../lib/motion';

  /**
   * The start page's toy: three example prints fanned out like a carousel,
   * one for each layout f/8 makes, in the current frame settings. They're
   * dealt onto the table on arrival; a tap sends the top print to the back.
   *
   *        ┌──┐┌──┐
   *      ┌─┤  ├┤  │   back, middle, front:
   *      │ └┬─┴┴─┬┘   each a little turned,
   *      └──┤    │    so the stack reads as several slides
   *         └────┘
   */

  const PHOTOS = {
    dusk: makePhoto('dusk', 3200, 4000),
    sea: makePhoto('sea', 6000, 4000),
    hills: makePhoto('hills', 6000, 4000),
    stone: makePhoto('stone', 6000, 4000),
  };

  const EXAMPLES: Slide[] = [
    { kind: 'single', photo: PHOTOS.dusk },
    { kind: 'single', photo: PHOTOS.sea },
    { kind: 'pair', photos: [PHOTOS.hills, PHOTOS.stone] },
  ];

  /** Where a print rests at each depth, front first: [x px, y px, turn deg]. */
  const POSES = [
    [0, 0, -2],
    [30, -8, 6],
    [-30, -4, -8],
  ] as const;

  const pose = (depth: number) => {
    const [x, y, r] = POSES[depth]!;
    return `translate(${x}px, ${y}px) rotate(${r}deg)`;
  };

  let layouts = $derived(EXAMPLES.map((slide) => layoutSlide(slide, store.frame)));

  /** Print indices, front first. */
  let order = $state([0, 1, 2]);
  const prints: HTMLElement[] = [];
  let shuffles = 0;

  /** The front print slides out to the right, ducks behind, and settles at the back. */
  function shuffle() {
    const front = order[0]!;
    order = [...order.slice(1), front];
    shuffles++;
    const print = prints[front];
    if (!print || prefersReducedMotion()) return;
    print.animate(
      [
        { transform: pose(0), zIndex: 3 },
        { transform: 'translate(118px, -14px) rotate(16deg)', zIndex: 3, offset: 0.45 },
        { transform: 'translate(118px, -14px) rotate(16deg)', zIndex: 0, offset: 0.46 },
        { transform: pose(2), zIndex: 0 },
      ],
      { duration: 620, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
    );
  }

  // One unprompted shuffle a moment after arriving, so the stack shows it can be played with.
  $effect(() => {
    if (prefersReducedMotion()) return;
    const timer = setTimeout(() => shuffles === 0 && shuffle(), 2600);
    return () => clearTimeout(timer);
  });
</script>

<!-- A toy for fingers; the text beside it says the same thing for VoiceOver. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="stack" aria-hidden="true" onclick={shuffle}>
  {#each layouts as layout, i (i)}
    {@const depth = order.indexOf(i)}
    <div
      class="print"
      bind:this={prints[i]}
      style:aspect-ratio="{layout.width} / {layout.height}"
      style:background={store.settings.color}
      style:transform={pose(depth)}
      style:z-index={3 - depth}
      style:--deal-delay="{(2 - i) * 90}ms"
    >
      {#each layout.placements as placement, p (placement.photoId)}
        <div
          class="photo {placement.photoId}"
          style:left="{(placement.dest.x / layout.width) * 100}%"
          style:top="{(placement.dest.y / layout.height) * 100}%"
          style:width="{(placement.dest.width / layout.width) * 100}%"
          style:height="{(placement.dest.height / layout.height) * 100}%"
          style:--develop-delay="{360 + (2 - i) * 90 + p * 120}ms"
        ></div>
      {/each}
    </div>
  {/each}
</div>

<style>
  .stack {
    position: relative;
    width: 128px;
    /* The tallest ratio (3:4) plus room for the turned corners. */
    height: 190px;
    margin-bottom: 20px;
    cursor: pointer;
    -webkit-user-select: none;
    user-select: none;
  }
  .print {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 8px;
    box-shadow: var(--print-shadow);
    transition:
      transform 520ms var(--ease-drawer),
      background-color 0.2s ease;
  }
  .photo {
    position: absolute;
  }
  /* Invented photos, in muted film colours: the only colour on screen is still a photo's. */
  .dusk {
    background:
      radial-gradient(circle at 50% 60%, #f7e4c6 0 8%, transparent 8.5%),
      linear-gradient(180deg, #edd1ae 0%, #d99c7c 48%, #8a5a62 72%, #4f3a48 100%);
  }
  .sea {
    background: linear-gradient(180deg, #dfe4e3 0%, #b9c7cb 52%, #6a8490 53%, #3f5763 100%);
  }
  .hills {
    background:
      radial-gradient(120% 70% at 30% 100%, #6d7a4e 0 50%, transparent 51%),
      linear-gradient(180deg, #e6e6d6 0%, #b8c09c 100%);
  }
  .stone {
    background: linear-gradient(200deg, #ece3d3 0%, #bfae91 58%, #7f6d55 100%);
  }

  @media (prefers-reduced-motion: no-preference) {
    .stack:active .print {
      scale: 0.98;
    }
    .print {
      animation: deal 640ms var(--ease-out) var(--deal-delay) backwards;
    }
    @keyframes deal {
      from {
        opacity: 0;
        translate: 0 56px;
        rotate: -6deg;
      }
    }
  }
  /* Each photo comes up out of the paper, like a print in the developer tray. */
  .photo {
    animation: develop 900ms ease-out var(--develop-delay) backwards;
  }
  @keyframes develop {
    from {
      opacity: 0;
      filter: saturate(0) contrast(0.6);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .photo {
      animation-duration: 400ms;
    }
  }
</style>
