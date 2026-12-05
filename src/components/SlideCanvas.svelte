<script lang="ts">
  import { store } from '../lib/app-store';
  import type { SlideLayout } from '../lib/layout/types';
  import { slideCanvas } from '../lib/flight';
  import { drawSlide } from '../lib/render/preview';

  /** `flies`: photos fly in and out of it on pair, unpair and swap (not the contact sheet's copies). */
  let { layout, label, flies = true }: { layout: SlideLayout; label: string; flies?: boolean } = $props();

  let canvas: HTMLCanvasElement;
  let cssWidth = $state(0);

  $effect(() => {
    // Never more pixels than the 1080 px slide itself: beyond that it's upscaled blur and memory.
    const width = Math.min(layout.width, Math.round(cssWidth * devicePixelRatio));
    if (!width) return;
    const scale = width / layout.width;
    const height = Math.round(layout.height * scale);
    const color = store.settings.color;
    // One draw per frame, however many changes (e.g. dragging the border slider) arrive in between.
    const frame = requestAnimationFrame(() => {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });
      if (ctx) drawSlide(ctx, layout, store.previewsOf, color, scale);
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<div
  class="slide"
  role="img"
  aria-label={label}
  bind:clientWidth={cssWidth}
  style:background={store.settings.color}
  style:aspect-ratio="{layout.width} / {layout.height}"
>
  <!-- Hidden while a photo flies off or onto it (lib/flight.ts): the paper behind shows. -->
  <canvas bind:this={canvas} {@attach flies && slideCanvas(() => layout)}></canvas>
</div>

<style>
  .slide {
    width: 100%;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
