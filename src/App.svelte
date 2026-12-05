<script lang="ts">
  import ExportSheet from './components/ExportSheet.svelte';
  import Icon from './components/Icon.svelte';
  import Logo from './components/Logo.svelte';
  import Pager from './components/Pager.svelte';
  import Segmented from './components/Segmented.svelte';
  import SelectionBar from './components/SelectionBar.svelte';
  import SettingsSheet from './components/SettingsSheet.svelte';
  import SlideList from './components/SlideList.svelte';
  import StartPrints from './components/StartPrints.svelte';
  import { store } from './lib/app-store';
  import { MAX_SLIDES } from './lib/carousel';
  import { tick } from './lib/haptics';
  import { barIn, toastIn, toastOut, viewTransition } from './lib/motion';
  import type { View } from './lib/store.svelte';

  const VIEWS = [
    { value: 'slides', label: 'Slides', icon: 'slides' },
    { value: 'preview', label: 'Preview', icon: 'preview' },
  ] as const satisfies readonly { value: View; label: string; icon: string }[];

  let settings: SettingsSheet;
  let exporter: ExportSheet;
  let fileInput: HTMLInputElement;
  let dragging = $state(false);
  /** The toast waits while it's being read (pointer or focus on it) or the app is in the background. */
  let toastHeld = $state(false);
  let hidden = $state(document.hidden);

  $effect(() => {
    if (!(store.notice || store.removed) || toastHeld || hidden) return;
    const timer = setTimeout(() => dismissToast(), 6000);
    return () => clearTimeout(timer);
  });

  /** A notice just goes; a removal becomes final, and its photos are let go. */
  function dismissToast() {
    toastHeld = false;
    if (store.notice) store.notice = null;
    else store.commitRemove();
  }

  /**
   * iOS anchors its Photo Library / Take Photo / Choose Files menu to the file
   * input, not to the button that was tapped, so move the input under the button first.
   */
  function pick(event: MouseEvent & { currentTarget: HTMLElement }) {
    const rect = event.currentTarget.getBoundingClientRect();
    fileInput.style.left = `${rect.left + rect.width / 2}px`;
    fileInput.style.top = `${rect.top + rect.height / 2}px`;
    fileInput.click();
  }

  function onFiles(event: Event & { currentTarget: HTMLInputElement }) {
    const files = event.currentTarget.files;
    if (files) void store.addFiles(files);
    event.currentTarget.value = '';
  }

  function onDragOver(event: DragEvent) {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    dragging = true;
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    if (event.dataTransfer?.files) void store.addFiles(event.dataTransfer.files);
  }

  let empty = $derived(store.slides.length === 0);
  let selecting = $derived(store.view === 'slides' && store.selection.length > 0);
</script>

<svelte:window ondragover={onDragOver} ondragleave={() => (dragging = false)} ondrop={onDrop} />
<svelte:document onvisibilitychange={() => (hidden = document.hidden)} />

<input bind:this={fileInput} class="sr-only file-input" type="file" accept="image/*" multiple onchange={onFiles} tabindex="-1" />

<!-- The preview fits the screen: no page scroll, the slide shrinks to make room. -->
<div class="app" class:fit={!empty && store.view === 'preview'}>
  <header class="top">
    <div class="title">
      <h1><Logo height={32} /></h1>
      {#if store.adding}
        <span class="muted tabular" role="status">Adding {store.adding.done + 1}/{store.adding.total}…</span>
      {/if}
    </div>
    <div class="top-actions">
      <button class="glass icon-button" aria-label="Frame settings" onclick={() => settings.open()}>
        <Icon name="sliders" size={22} />
      </button>
      <!-- Always here, so the first photo landing doesn't slide the settings button out from under a tap. -->
      <button
        class="glass primary export"
        onclick={() => exporter.open()}
        disabled={empty || !!store.adding || store.slides.length > MAX_SLIDES}
      >
        Export
      </button>
    </div>
  </header>

  <main>
    {#if empty}
      <section class="empty">
        <StartPrints />
        <h2>Every photo, the same frame</h2>
        <p class="muted">
          Pick photos from your camera roll. Each becomes a slide with the same border, ready for an Instagram
          carousel, and they never leave this device.
        </p>
        <button class="glass primary pill" onclick={pick} disabled={!!store.adding} {@attach tick}>
          <Icon name="plus" size={20} />
          Add photos
        </button>
        <p class="muted drop-hint">or drop them anywhere</p>
        <p class="muted fine-print">No account, no tracking, nothing uploaded.</p>
      </section>
    {:else if store.view === 'slides'}
      <SlideList />
    {:else}
      <Pager />
    {/if}
  </main>

  {#if !empty}
    <nav class="bottom">
      {#if selecting}
        <div class="glass capsule selecting" in:barIn>
          <SelectionBar />
        </div>
      {:else}
        <div class="views" in:barIn>
          <Segmented options={VIEWS} value={store.view} label="View" onselect={(view) => viewTransition(() => (store.view = view))} />
        </div>
        <button class="glass primary add" aria-label="Add photos" onclick={pick} disabled={!!store.adding} in:barIn {@attach tick}>
          <Icon name="plus" size={24} />
        </button>
      {/if}
    </nav>
  {/if}
</div>

<div class="toast-region" role="status">
  {#if store.notice || store.removed}
    <div
      class="toast glass"
      role="group"
      aria-label="Notice"
      in:toastIn
      out:toastOut
      onpointerenter={() => (toastHeld = true)}
      onpointerleave={() => (toastHeld = false)}
      onfocusin={() => (toastHeld = true)}
      onfocusout={() => (toastHeld = false)}
    >
      <span>{store.notice ?? store.removed?.text}</span>
      {#if !store.notice && store.removed}
        <button
          class="ghost undo"
          onclick={() => {
            toastHeld = false;
            store.undoRemove();
          }}
          {@attach tick}
        >
          Undo
        </button>
      {/if}
      <button class="ghost icon-button" aria-label="Dismiss" onclick={dismissToast}>
        <Icon name="close" size={18} />
      </button>
    </div>
  {/if}
</div>

{#if dragging}
  <div class="drop" aria-hidden="true">Drop photos to add them</div>
{/if}

<SettingsSheet bind:this={settings} />
<ExportSheet bind:this={exporter} />

<style>
  .app {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    max-width: 720px;
    margin: 0 auto;
  }
  .top {
    view-transition-name: top-bar;
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 60px;
    padding: calc(8px + env(safe-area-inset-top)) 12px 8px 16px;
    background: var(--bg);
  }
  .title {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .top-actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  h1 {
    margin: 0;
    line-height: 0;
  }
  .title .muted {
    font-size: 15px;
    white-space: nowrap;
  }
  main {
    flex: 1;
    padding-bottom: 12px;
  }
  .fit {
    height: 100dvh;
    min-height: 0;
    overflow: hidden;
  }
  .fit main {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding-bottom: 0;
  }
  .file-input {
    position: fixed;
    top: 0;
    left: 0;
  }
  .empty {
    display: grid;
    justify-items: center;
    gap: 12px;
    text-align: center;
    padding: 14dvh 32px 0;
  }
  /* The words follow the prints onto the table. */
  @media (prefers-reduced-motion: no-preference) {
    .empty > :not(:global(.stack)) {
      animation: rise 520ms var(--ease-out) backwards;
    }
    .empty > h2 {
      animation-delay: 380ms;
    }
    .empty > p {
      animation-delay: 440ms;
    }
    .empty > button {
      animation-delay: 500ms;
    }
    .empty > .drop-hint {
      animation-delay: 540ms;
    }
    .empty > .fine-print {
      animation-delay: 580ms;
    }
    @keyframes rise {
      from {
        opacity: 0;
        translate: 0 8px;
      }
    }
  }
  .empty h2 {
    margin: 0;
    font-size: 22px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .export {
    padding: 0 20px;
    font-weight: 600;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 52px;
    padding: 0 24px 0 20px;
    font-weight: 600;
  }
  .empty p {
    margin: 0;
    max-width: 32ch;
    text-wrap: pretty;
  }
  .drop-hint {
    font-size: 14px;
  }
  .empty .fine-print {
    font-size: 13px;
    margin-top: 4px;
    max-width: none;
  }
  @media (pointer: coarse) {
    .drop-hint {
      display: none;
    }
  }
  /* Floats over the content, which scrolls underneath; only the controls take taps. */
  .bottom {
    view-transition-name: bottom-bar;
    position: sticky;
    bottom: 0;
    /* Above photos flying over the list (lib/flight.ts). */
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 16px calc(12px + env(safe-area-inset-bottom));
    pointer-events: none;
  }
  .bottom > * {
    pointer-events: auto;
  }
  .capsule {
    flex: 1;
    min-width: 0;
    height: 56px;
    display: flex;
    align-items: center;
    padding: 0 5px;
    border-radius: 999px;
  }
  .views {
    flex: 1;
    min-width: 0;
  }
  .views :global(.segmented) {
    --pad: 5px;
    height: 56px;
    padding: 5px;
  }
  .selecting {
    padding: 0 6px;
  }
  .add {
    flex: none;
    width: 56px;
    height: 56px;
    padding: 0;
    display: grid;
    place-items: center;
  }
  .toast-region {
    position: fixed;
    left: 50%;
    bottom: calc(88px + env(safe-area-inset-bottom));
    transform: translateX(-50%);
    width: min(calc(100% - 32px), 480px);
    z-index: 10;
  }
  /* A pill while it fits on one line (radius = half its 52 px height), a rounded card once it wraps. */
  .toast {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 4px 4px 4px 16px;
    border-radius: 26px;
  }
  .toast span {
    flex: 1;
    min-width: 0;
    padding: 10px 0;
    overflow-wrap: anywhere;
  }
  .toast button {
    flex: none;
    color: inherit;
  }
  .toast .undo {
    position: relative;
    padding: 0 14px;
    font-weight: 600;
  }
  .drop {
    position: fixed;
    inset: 12px;
    display: grid;
    place-items: center;
    border: 2px dashed var(--accent);
    border-radius: 16px;
    background: color-mix(in srgb, var(--bg) 85%, transparent);
    font-size: 18px;
    pointer-events: none;
    z-index: 20;
  }
</style>
