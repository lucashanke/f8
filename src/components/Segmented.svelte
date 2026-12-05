<script lang="ts" generics="T extends string">
  let {
    options,
    value,
    label,
    onselect,
    quiet = false,
  }: {
    options: readonly { value: T; label: string }[];
    value: T;
    label: string;
    onselect: (value: T) => void;
    /** Small text options without the glass capsule, for secondary choices. */
    quiet?: boolean;
  } = $props();
</script>

<div class="segmented" class:glass={!quiet} class:quiet role="group" aria-label={label}>
  {#each options as option (option.value)}
    <button aria-pressed={value === option.value} onclick={() => onselect(option.value)}>{option.label}</button>
  {/each}
</div>
