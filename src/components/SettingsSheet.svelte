<script lang="ts">
  import { store } from '../lib/app-store';
  import { MAX_BORDER, RATIOS, type Ratio } from '../lib/layout/frame';
  import { COLOR_PRESETS, SHARPEN, type Sharpen } from '../lib/settings';
  import Segmented from './Segmented.svelte';
  import Sheet from './Sheet.svelte';

  let sheet: Sheet;

  export function open() {
    sheet.open();
  }

  const capitalise = (s: string) => s[0]!.toUpperCase() + s.slice(1);
  const ratios = (Object.keys(RATIOS) as Ratio[]).map((value) => ({ value, label: value }));
  const sharpens = (Object.keys(SHARPEN) as Sharpen[]).map((value) => ({ value, label: capitalise(value) }));
  const isPreset = $derived(COLOR_PRESETS.some((c) => c.value === store.settings.color));
</script>

<Sheet bind:this={sheet} title="Frame">
  {#snippet action()}
    <button class="glass primary" onclick={() => sheet.close()}>Done</button>
  {/snippet}

  <div class="field">
    <span class="label">Ratio</span>
    <Segmented
      options={ratios}
      value={store.settings.ratio}
      label="Ratio"
      onselect={(ratio) => store.setSettings({ ratio })}
    />
    <span class="hint tabular">
      {store.frame.width} × {store.frame.height},
      {store.settings.ratio === '3:4' ? 'matches the profile grid.' : 'for scheduling tools. The grid trims its sides.'}
    </span>
  </div>

  <label class="field">
    <span class="label row">
      <span>Border</span>
      <span class="tabular">{store.settings.border} px</span>
    </span>
    <input
      type="range"
      min="0"
      max={MAX_BORDER}
      step="1"
      value={store.settings.border}
      oninput={(e) => store.setSettings({ border: e.currentTarget.valueAsNumber })}
    />
    <span class="hint">Same on all four sides and between paired photos.</span>
  </label>

  <div class="field">
    <span class="label">Border colour</span>
    <div class="swatches">
      {#each COLOR_PRESETS as preset (preset.value)}
        <button
          class="swatch"
          aria-pressed={store.settings.color === preset.value}
          aria-label={preset.name}
          style:--swatch={preset.value}
          onclick={() => store.setSettings({ color: preset.value })}
        ></button>
      {/each}
      <label class="swatch custom" class:active={!isPreset} style:--swatch={store.settings.color}>
        <span class="sr-only">Custom colour</span>
        <input
          type="color"
          value={store.settings.color}
          oninput={(e) => store.setSettings({ color: e.currentTarget.value.toLowerCase() })}
        />
      </label>
    </div>
  </div>

  <div class="field">
    <span class="label">Sharpening</span>
    <Segmented
      options={sharpens}
      value={store.settings.sharpen}
      label="Sharpening"
      onselect={(sharpen) => store.setSettings({ sharpen })}
    />
    <span class="hint">Applied to the exported files, for screens.</span>
  </div>
</Sheet>

<style>
  .row {
    display: flex;
    justify-content: space-between;
  }
  input[type='range'] {
    width: 100%;
    height: var(--tap);
    accent-color: var(--accent);
  }
  .swatches {
    display: flex;
    gap: 12px;
  }
  .swatch {
    width: var(--tap);
    height: var(--tap);
    min-height: 0;
    padding: 0;
    border-radius: 50%;
    background: var(--swatch);
    border: 1px solid var(--border);
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.08);
    position: relative;
    cursor: pointer;
  }
  .swatch[aria-pressed='true'],
  .swatch.active {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .custom {
    background: conic-gradient(red, yellow, lime, cyan, blue, magenta, red);
  }
  .custom.active {
    background: var(--swatch);
  }
  .custom input {
    position: absolute;
    inset: 0;
    opacity: 0;
    width: 100%;
    height: 100%;
    cursor: pointer;
  }
</style>
