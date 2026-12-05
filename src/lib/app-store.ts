import { Store, type KeyValueStorage } from './store.svelte';

/** In-memory stand-in for when the browser blocks localStorage (reading it throws). */
const NO_STORAGE: KeyValueStorage = { getItem: () => null, setItem: () => {} };

function browserStorage(): KeyValueStorage {
  try {
    return window.localStorage;
  } catch {
    return NO_STORAGE;
  }
}

/** The app's one store, saving settings to this browser. Tests build their own Store. */
export const store = new Store(browserStorage());
