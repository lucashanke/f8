import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { store } from './lib/app-store';
import { installUpdates } from './lib/install-updates.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('#app missing');

installUpdates(store);

// iOS Safari only applies :active (all press feedback here) once the page listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });

export default mount(App, { target });

if (import.meta.env.DEV) {
  const [{ datasetFromUrl, loadDataset }, { default: DataToggle }] = await Promise.all([
    import('./dev/fixtures'),
    import('./dev/DataToggle.svelte'),
  ]);
  const dataset = datasetFromUrl(new URL(location.href));
  mount(DataToggle, { target: document.body, props: { current: dataset } });
  if (dataset) void loadDataset(store, dataset);
}
