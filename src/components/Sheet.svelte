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

  /** Playing the exit before the dialog really closes. */
  let closing = $state(false);

  export function open() {
    closing = false;
    dialog.showModal();
  }

  /*
   * Safari drops a closed dialog from the top layer at once, so a CSS exit
   * transition never shows there. Slide it out first, then close it.
   */
  export function close() {
    if (!dialog.open || closing) return;
    closing = true;
    // As long as the closing transition below (0.22s), then really close.
    setTimeout(() => {
      closing = false;
      dialog.close();
    }, 230);
  }

  /*
   * Phones: pull the sheet down to dismiss it, like an iOS sheet. It follows
   * the finger (only once its content is scrolled to the top, and never from a
   * control such as the border slider); let go past a third of its height, or
   * with a downward flick, and it slides away, otherwise it springs back.
   */
  let panel: HTMLDivElement;
  const SWIPE = '(max-width: 599px)';
  /** Downward speed, px/ms, that dismisses however short the pull. */
  const FLICK = 0.5;

  $effect(() => {
    let pull: { startY: number; dy: number; last: { t: number; y: number }; velocity: number } | null = null;

    function ontouchstart(event: TouchEvent) {
      const touch = event.touches[0];
      const target = event.target as Element;
      if (event.touches.length !== 1 || !touch || !matchMedia(SWIPE).matches) return;
      if (target.closest('input, select, textarea')) return;
      pull = { startY: touch.clientY, dy: 0, last: { t: event.timeStamp, y: touch.clientY }, velocity: 0 };
    }

    function ontouchmove(event: TouchEvent) {
      const touch = event.touches[0];
      if (!pull || !touch) return;
      const dy = touch.clientY - pull.startY;
      // Scrolling the content (or pulling up) is the content's; a pull from the top is the sheet's.
      if (pull.dy === 0 && (dy <= 0 || panel.scrollTop > 0)) {
        if (Math.abs(dy) > 4) pull = null;
        return;
      }
      event.preventDefault();
      const dt = event.timeStamp - pull.last.t;
      if (dt > 0) pull.velocity = (touch.clientY - pull.last.y) / dt;
      pull.last = { t: event.timeStamp, y: touch.clientY };
      pull.dy = Math.max(0, dy);
      dialog.style.transition = 'none';
      dialog.style.translate = `0 ${pull.dy}px`;
    }

    function ontouchend() {
      if (!pull) return;
      const { dy, velocity } = pull;
      pull = null;
      if (dy === 0) return;
      // Hand back to the CSS transitions, which carry on from where the finger left the sheet.
      dialog.style.transition = '';
      dialog.style.translate = '';
      if (dy > dialog.offsetHeight / 3 || velocity > FLICK) close();
    }

    panel.addEventListener('touchstart', ontouchstart, { passive: true });
    panel.addEventListener('touchmove', ontouchmove, { passive: false });
    panel.addEventListener('touchend', ontouchend);
    panel.addEventListener('touchcancel', ontouchend);
    return () => {
      panel.removeEventListener('touchstart', ontouchstart);
      panel.removeEventListener('touchmove', ontouchmove);
      panel.removeEventListener('touchend', ontouchend);
      panel.removeEventListener('touchcancel', ontouchend);
    };
  });

  /** Escape: animate out like any other dismissal. */
  function oncancel(event: Event) {
    event.preventDefault();
    close();
  }
</script>

<!-- A tap on the backdrop (the dialog itself, outside .sheet) closes it. -->
<dialog
  bind:this={dialog}
  class:closing
  aria-labelledby={id}
  {onclose}
  {oncancel}
  onclick={(e) => e.target === dialog && close()}
>
  <!--
    showModal() focuses the first control, and iOS Safari rings it as if reached by keyboard.
    Focus the panel instead: Tab still goes to the first control.
  -->
  <!-- svelte-ignore a11y_autofocus -->
  <div class="sheet glass" tabindex="-1" autofocus bind:this={panel}>
    <span class="grabber" aria-hidden="true"></span>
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
  /* A phone sheet shows it can be pulled down. */
  .grabber {
    display: none;
  }
  @media (max-width: 599px) {
    .grabber {
      display: block;
      justify-self: center;
      width: 36px;
      height: 5px;
      margin: -8px 0 -12px;
      border-radius: 999px;
      background: var(--fill-strong);
    }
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
  dialog:not([open])::backdrop,
  dialog.closing,
  dialog.closing::backdrop {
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
    dialog:not([open]),
    dialog.closing {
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
      dialog:not([open]),
      dialog.closing {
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
