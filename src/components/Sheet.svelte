<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    action,
    onclose,
    children,
  }: { title: string; action: Snippet; onclose?: () => void; children: Snippet } = $props();

  const id = $props.id();
  let dialog: HTMLDialogElement;

  export function open() {
    dialog.showModal();
  }

  export function close() {
    dialog.close();
  }
</script>

<!-- A tap on the backdrop (the dialog itself, outside .sheet) closes it. -->
<dialog bind:this={dialog} aria-labelledby={id} {onclose} onclick={(e) => e.target === dialog && dialog.close()}>
  <!--
    showModal() focuses the first control, and iOS Safari rings it as if reached by keyboard.
    Focus the panel instead: Tab still goes to the first control.
  -->
  <!-- svelte-ignore a11y_autofocus -->
  <div class="sheet glass" tabindex="-1" autofocus>
    <header>
      <h2 {id}>{title}</h2>
      {@render action()}
    </header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog {
    width: min(100%, 480px);
    max-width: 100%;
    max-height: calc(100dvh - env(safe-area-inset-top, 0px) - 8px);
    margin: auto auto 0;
    padding: 0;
    border: none;
    border-radius: 24px 24px 0 0;
    background: none;
    color: var(--text);
    overflow: visible;
  }
  @media (min-width: 600px) {
    dialog {
      margin: auto;
      border-radius: 24px;
    }
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.25);
  }
  /*
   * Phones: slide up from the bottom edge, and back down on close.
   * Wide screens: rise 16px and fade. Reduced motion: fade only, everywhere.
   */
  dialog,
  dialog::backdrop {
    transition:
      translate 0.32s var(--ease-drawer),
      opacity 0.2s var(--ease-out),
      display 0.32s allow-discrete,
      overlay 0.32s allow-discrete;
  }
  dialog:not([open]),
  dialog:not([open])::backdrop {
    opacity: 0;
    /* Closing is the system answering: quicker than opening. */
    transition-duration: 0.22s, 0.15s, 0.22s, 0.22s;
  }
  @starting-style {
    dialog[open],
    dialog[open]::backdrop {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    dialog:not([open]) {
      translate: 0 100%;
      opacity: 1;
    }
    @starting-style {
      dialog[open] {
        translate: 0 100%;
        opacity: 1;
      }
    }
    @media (min-width: 600px) {
      dialog:not([open]) {
        translate: 0 16px;
        opacity: 0;
      }
      @starting-style {
        dialog[open] {
          translate: 0 16px;
          opacity: 0;
        }
      }
    }
  }
  /* A whole panel of text needs more tint than a small control to stay readable. */
  /* A phone in landscape is shorter than a sheet: scroll inside it, without dragging the page along. */
  .sheet {
    max-height: inherit;
    overflow-y: auto;
    overscroll-behavior: contain;
    background: var(--glass-sheet);
    border-radius: inherit;
    display: grid;
    gap: 20px;
    padding: 16px 16px calc(24px + env(safe-area-inset-bottom));
  }
  .sheet:focus {
    outline: none;
  }
  @media (prefers-reduced-transparency: reduce) {
    .sheet {
      background: var(--surface);
    }
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }
</style>
