import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { store } from './lib/app-store';
import { installUpdates } from './lib/install-updates.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('#app missing');

installUpdates(store);

export default mount(App, { target });
