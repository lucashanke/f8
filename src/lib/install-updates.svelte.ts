import { registerSW } from 'virtual:pwa-register';
import type { Store } from './store.svelte';
import { UpdateGate } from './update-gate';

/**
 * Register the service worker. A new version applies as soon as no carousel
 * is open (now, or the moment the last slide is removed). An installed app
 * resumed from the background doesn't navigate, so check for updates whenever
 * it comes back to the foreground.
 */
export function installUpdates(store: Store): void {
  const gate = new UpdateGate(
    () => store.slides.length === 0 && !store.adding,
    () => void updateSW(true),
  );
  const updateSW = registerSW({
    onNeedRefresh: () => gate.ready(),
    onRegisteredSW: (_url, registration) => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void registration?.update();
      });
    },
  });
  $effect.root(() => {
    $effect(() => {
      if (store.slides.length === 0 && !store.adding) gate.poke();
    });
  });
}
