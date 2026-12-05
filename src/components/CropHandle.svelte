<script lang="ts">
  import { quintOut } from 'svelte/easing';
  import { store } from '../lib/app-store';
  import { buzz, tick } from '../lib/haptics';
  import { prefersReducedMotion } from '../lib/motion';
  import type { Anchor, Rect } from '../lib/layout/types';

  /**
   * Lies over one cropped photo on a preview slide. The photo follows the
   * finger up and down, then glides to the nearest of three stops on release
   * (a flick carries on to the next one): drag down to see more of its top,
   * up for its bottom. The small button cycles the same stops, for a tap or VoiceOver.
   *
   *   source.y   0 ─────── travel/2 ─────── travel
   *   anchor    top        centre          bottom
   */
  let {
    photoId,
    anchor,
    dest,
    slideWidth,
    slideHeight,
    sourceY,
    sourceHeight,
    travel,
    label,
    onlive,
  }: {
    photoId: string;
    anchor: Anchor;
    dest: Rect;
    slideWidth: number;
    slideHeight: number;
    /** Where the crop starts in the photo, in photo pixels. */
    sourceY: number;
    sourceHeight: number;
    /** How far the crop can move: photo height minus the height kept. */
    travel: number;
    label: string;
    /** The crop's top while dragging or settling, in photo pixels; null once it rests on a stop. */
    onlive: (y: number | null) => void;
  } = $props();

  const STOPS: readonly Anchor[] = ['top', 'center', 'bottom'];
  const NAMES: Record<Anchor, string> = { top: 'top', center: 'centre', bottom: 'bottom' };
  /** A barely-cropped photo still takes this much finger travel from top to bottom, so the stops can be hit. */
  const MIN_DRAG = 96;
  /** Movement before a press becomes a drag, so a tap doesn't nudge the photo. */
  const SLOP = 4;
  /** How far ahead a flick is projected when choosing the stop. */
  const FLICK_MS = 140;

  const stopY = (i: number) => (i === 0 ? 0 : i === 2 ? travel : Math.floor(travel / 2));
  const nearest = (y: number) => Math.max(0, Math.min(2, Math.round((y / travel) * 2)));

  let drag = $state<{
    pointerId: number;
    startY: number;
    from: number;
    /** Photo pixels per screen pixel of finger movement. */
    rate: number;
    moved: boolean;
    y: number;
    last: { t: number; y: number };
    velocity: number;
  } | null>(null);
  /** The stop under the photo right now, shown on the button while dragging. */
  let showing = $state<Anchor | null>(null);
  let settle = 0;

  function set(index: number) {
    const next = STOPS[Math.max(0, Math.min(STOPS.length - 1, index))]!;
    if (next !== anchor) store.setAnchor(photoId, next);
  }

  function onpointerdown(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (!event.isPrimary || event.button !== 0 || !travel) return;
    cancelAnimationFrame(settle);
    const screenPerPhoto = event.currentTarget.getBoundingClientRect().height / sourceHeight;
    const rate = Math.min(1 / screenPerPhoto, travel / MIN_DRAG);
    drag = {
      pointerId: event.pointerId,
      startY: event.clientY,
      from: sourceY,
      rate,
      moved: false,
      y: sourceY,
      last: { t: event.timeStamp, y: sourceY },
      velocity: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onpointermove(event: PointerEvent) {
    if (drag?.pointerId !== event.pointerId) return;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(dy) < SLOP) return;
    drag.moved = true;
    // Moving the photo down brings its top into view.
    const y = Math.max(0, Math.min(travel, drag.from - dy * drag.rate));
    const dt = event.timeStamp - drag.last.t;
    if (dt > 0) drag.velocity = (y - drag.last.y) / dt;
    drag.last = { t: event.timeStamp, y };
    drag.y = y;
    onlive(y);
    const stop = STOPS[nearest(y)]!;
    if (showing !== null && stop !== showing) buzz(6);
    showing = stop;
  }

  function end(event: PointerEvent) {
    if (drag?.pointerId !== event.pointerId) return;
    const { moved, y, velocity } = drag;
    drag = null;
    if (!moved) return;
    const target = nearest(Math.max(0, Math.min(travel, y + velocity * FLICK_MS)));
    glide(y, target);
  }

  /** Ease the crop from where the finger left it onto the stop, then make the stop real. */
  function glide(from: number, target: number) {
    const to = stopY(target);
    const done = () => {
      showing = null;
      set(target);
      onlive(null);
    };
    if (prefersReducedMotion() || from === to) return done();
    const duration = 180 + 160 * Math.min(1, Math.abs(to - from) / travel);
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      onlive(from + (to - from) * quintOut(t));
      if (t < 1) settle = requestAnimationFrame(step);
      else done();
    };
    settle = requestAnimationFrame(step);
  }

  $effect(() => () => cancelAnimationFrame(settle));

  function cycle() {
    set((STOPS.indexOf(anchor) + 1) % STOPS.length);
  }

  let shown = $derived(showing ?? anchor);
</script>

<!-- The drag is a pointer shortcut; the button inside is the same control for keyboards and VoiceOver. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="crop"
  class:dragging={drag?.moved}
  style:left="{(dest.x / slideWidth) * 100}%"
  style:top="{(dest.y / slideHeight) * 100}%"
  style:width="{(dest.width / slideWidth) * 100}%"
  style:height="{(dest.height / slideHeight) * 100}%"
  {onpointerdown}
  {onpointermove}
  onpointerup={end}
  onpointercancel={end}
>
  <button
    class="glass icon-button stop"
    aria-label="{label}: showing the {NAMES[anchor]}. Change"
    onpointerdown={(e) => e.stopPropagation()}
    onclick={cycle}
    {@attach tick}
  >
    <!-- Three stops, top to bottom; the one in use (or under the finger) carries the logo's index red. -->
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      {#each STOPS as stop, i (stop)}
        <rect
          x={stop === shown ? 2 : 4}
          y={2 + i * 6}
          width={stop === shown ? 14 : 10}
          height="2.5"
          rx="1.25"
          class:on={stop === shown}
        />
      {/each}
    </svg>
  </button>
</div>

<style>
  .crop {
    position: absolute;
    /* Sideways is still a swipe to the next slide; up and down is ours. */
    touch-action: pan-x;
    cursor: ns-resize;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }
  .crop.dragging {
    outline: 2px solid rgb(255 255 255 / 0.85);
    outline-offset: -2px;
  }
  .stop {
    position: absolute;
    top: 8px;
    left: 8px;
    cursor: pointer;
  }
  rect {
    fill: currentColor;
    opacity: 0.55;
    transition:
      x 0.16s var(--ease-out),
      width 0.16s var(--ease-out),
      opacity 0.16s ease;
  }
  rect.on {
    fill: var(--index);
    opacity: 1;
  }
</style>
