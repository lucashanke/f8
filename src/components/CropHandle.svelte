<script lang="ts">
  import { store } from '../lib/app-store';
  import type { Anchor, Rect } from '../lib/layout/types';

  /**
   * Lies over one cropped photo on a preview slide. Drag the photo up or down
   * and it snaps to the part kept: drag down to see more of its top, up for its
   * bottom. The small button cycles the same three stops, for a tap or VoiceOver.
   */
  let {
    photoId,
    anchor,
    dest,
    slideWidth,
    slideHeight,
    label,
  }: { photoId: string; anchor: Anchor; dest: Rect; slideWidth: number; slideHeight: number; label: string } =
    $props();

  const STOPS: readonly Anchor[] = ['top', 'center', 'bottom'];
  const NAMES: Record<Anchor, string> = { top: 'top', center: 'centre', bottom: 'bottom' };
  /** Screen pixels of drag per stop. */
  const STEP = 36;

  let drag = $state<{ pointerId: number; y: number; from: number } | null>(null);

  function set(index: number) {
    const next = STOPS[Math.max(0, Math.min(STOPS.length - 1, index))]!;
    if (next !== anchor) store.setAnchor(photoId, next);
  }

  function onpointerdown(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (!event.isPrimary || event.button !== 0) return;
    drag = { pointerId: event.pointerId, y: event.clientY, from: STOPS.indexOf(anchor) };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onpointermove(event: PointerEvent) {
    if (drag?.pointerId !== event.pointerId) return;
    // Moving the photo down brings its top into view.
    set(drag.from - Math.round((event.clientY - drag.y) / STEP));
  }

  function end(event: PointerEvent) {
    if (drag?.pointerId === event.pointerId) drag = null;
  }

  function cycle() {
    set((STOPS.indexOf(anchor) + 1) % STOPS.length);
  }
</script>

<!-- The drag is a pointer shortcut; the button inside is the same control for keyboards and VoiceOver. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="crop"
  class:dragging={drag}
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
  >
    <!-- Three stops, top to bottom; the one in use carries the logo's index red. -->
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      {#each STOPS as stop, i (stop)}
        <rect
          x={stop === anchor ? 2 : 4}
          y={2 + i * 6}
          width={stop === anchor ? 14 : 10}
          height="2.5"
          rx="1.25"
          class:on={stop === anchor}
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
