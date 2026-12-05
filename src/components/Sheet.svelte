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
  <div class="sheet">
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
    margin: auto auto 0;
    padding: 0;
    border: none;
    border-radius: 16px 16px 0 0;
    background: var(--surface);
    color: var(--text);
  }
  @media (min-width: 600px) {
    dialog {
      margin: auto;
      border-radius: 16px;
    }
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.4);
  }
  .sheet {
    display: grid;
    gap: 20px;
    padding: 16px 16px calc(24px + env(safe-area-inset-bottom));
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
  }
</style>
