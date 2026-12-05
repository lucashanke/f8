<script lang="ts" generics="T extends string">
  import type { ComponentProps } from 'svelte';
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
</script>

<div class="segmented glass" role="group" aria-label={label}>
  {#each options as option (option.value)}
    <button aria-pressed={value === option.value} onclick={() => onselect(option.value)}>
      {#if option.icon}<Icon name={option.icon} size={20} />{/if}
      {option.label}
    </button>
  {/each}
</div>

<style>
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }
</style>
