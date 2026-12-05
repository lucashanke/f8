import { svelte } from '@sveltejs/vite-plugin-svelte';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { APP_NAME, BG_DARK, BG_LIGHT, DESCRIPTION } from './src/brand.ts';

/** Fills %APP_NAME%, %DESCRIPTION%, %BG_LIGHT% and %BG_DARK% in index.html. */
const brandHtml = (): Plugin => ({
  name: 'brand-html',
  transformIndexHtml: (html) =>
    Object.entries({ APP_NAME, DESCRIPTION, BG_LIGHT, BG_DARK }).reduce(
      (out, [key, value]) => out.replaceAll(`%${key}%`, value),
      html,
    ),
});

export default defineConfig({
  base: '/f8/',
  plugins: [
    svelte(),
    brandHtml(),
    VitePWA({
      // No automatic reload: src/lib/install-updates.svelte.ts applies a new version only when no carousel is open.
      registerType: 'prompt',
      // Install icons are fetched by the OS when installing, so only the favicon needs precaching.
      includeManifestIcons: false,
      includeAssets: ['icon.svg', 'favicon.ico'],
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        description: DESCRIPTION,
        orientation: 'portrait',
        background_color: BG_LIGHT,
        theme_color: BG_LIGHT,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          // Smaller artwork, so Android's circle and squircle masks don't crop the ƒ or the index mark.
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    include: ['tests/**/*.test.ts'],
    // Vitest blanks CSS by default; tests/brand.test.ts reads app.css.
    css: { include: [/app\.css/] },
  },
});
