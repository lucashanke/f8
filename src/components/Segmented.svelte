<script lang="ts" generics="T extends string">
  let {
    options,
    value,
    label,
    onselect,
  }: {
    options: readonly { value: T; label: string }[];
    value: T;
    label: string;
    onselect: (value: T) => void;
  } = $props();
</script>

<div class="segmented glass" role="group" aria-label={label}>
  {#each options as option (option.value)}
    <button aria-pressed={value === option.value} onclick={() => onselect(option.value)}>{option.label}</button>
  {/each}
</div>
