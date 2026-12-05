<script lang="ts" generics="T extends string">
  import type { ComponentProps } from 'svelte';
  import { tick } from '../lib/haptics';
  import Icon from './Icon.svelte';

  type IconName = ComponentProps<typeof Icon>['name'];

  let {
    options,
    value,
    label,
    onselect,
  }: {
    options: readonly { value: T; label: string; icon?: IconName }[];
    value: T;
    label: string;
    onselect: (value: T) => void;
  } = $props();

  let index = $derived(options.findIndex((o) => o.value === value));
</script>

<!-- One pill under the chosen option, which slides across to the next choice rather than jumping. -->
<div class="segmented glass" role="group" aria-label={label} style:--count={options.length} style:--index={index}>
  {#if index >= 0}<span class="pill" aria-hidden="true"></span>{/if}
  {#each options as option (option.value)}
    <button aria-pressed={value === option.value} onclick={() => onselect(option.value)} {@attach tick}>
      {#if option.icon}<Icon name={option.icon} size={20} />{/if}
      {option.label}
    </button>
  {/each}
</div>

<style>
  button {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }
  /*
   * Columns are equal (1fr) with a 2px gap inside the 4–5px padding, so the
   * pill's width and step follow from the count:
   *   width = (100% - padding*2 - gap*(n-1)) / n,   step = width + gap
   */
  .pill {
    --gap: 2px;
    position: absolute;
    top: var(--pad, 4px);
    bottom: var(--pad, 4px);
    left: var(--pad, 4px);
    width: calc((100% - 2 * var(--pad, 4px) - (var(--count) - 1) * var(--gap)) / var(--count));
    translate: calc(var(--index) * (100% + var(--gap))) 0;
    border-radius: 999px;
    background: var(--glass-pill);
    pointer-events: none;
  }
  @media (prefers-reduced-motion: no-preference) {
    .pill {
      transition: translate 380ms var(--ease-drawer);
    }
  }
  .segmented :global(button[aria-pressed='true']) {
    background: transparent;
  }
</style>
