import { Store } from './store.svelte';

/** The app's one store, saving settings to this browser. Tests build their own Store. */
export const store = new Store(localStorage);
