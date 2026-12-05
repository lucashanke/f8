import { describe, expect, it } from 'vitest';
import html from '../index.html?raw';
import iconSvg from '../public/icon.svg?raw';
import logo from '../src/components/Logo.svelte?raw';
import { BG_DARK, BG_LIGHT, INDEX_RED } from '../src/brand';
import css from '../src/app.css?raw';
import { COLOR_PRESETS } from '../src/lib/settings';

function bg(block: string): string | undefined {
  return /--bg:\s*(#[0-9a-f]{6})/i.exec(block)?.[1]?.toLowerCase();
}

describe('brand colours stay in step', () => {
  it('app.css light --bg is BG_LIGHT', () => {
    expect(bg(css.split('@media (prefers-color-scheme: dark)')[0]!)).toBe(BG_LIGHT);
  });

  it('app.css dark --bg is BG_DARK', () => {
    const dark = css.split('@media (prefers-color-scheme: dark)')[1];
    expect(dark).toBeDefined();
    expect(bg(dark!)).toBe(BG_DARK);
  });

  it('app.css light --index is the logo red', () => {
    const light = css.split('@media (prefers-color-scheme: dark)')[0]!;
    expect(/--index:\s*(#[0-9a-f]{6})/i.exec(light)?.[1]?.toLowerCase()).toBe(INDEX_RED);
  });

  it('the logo draws its index mark in the logo red', () => {
    expect(logo).toContain(`fill="${INDEX_RED}"`);
  });

  it('index.html takes its name, description and colours from brand.ts', () => {
    for (const key of ['APP_NAME', 'DESCRIPTION', 'BG_LIGHT', 'BG_DARK']) {
      expect(html).toContain(`%${key}%`);
    }
    expect(html).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it('the icon draws its glyphs in the default border colour', () => {
    expect(iconSvg).toContain(`fill="${COLOR_PRESETS[0]!.value}"`);
  });
});
