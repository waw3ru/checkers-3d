import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { registerSW } from 'virtual:pwa-register';
import App from './App.vue';
import { useGameStore } from './stores/game';
import './styles/main.scss';

const pinia = createPinia();
const store = useGameStore(pinia);

// Registers the Workbox service worker that precaches the whole app shell.
// `registerType: 'prompt'` keeps an active game from reloading unexpectedly.
const updateSW = registerSW({
  onOfflineReady: () => store.setOfflineReady(true),
  onNeedRefresh: () => store.setSWUpdate(() => updateSW(true)),
});

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  store.setInstallPrompt(event);
});
window.addEventListener('appinstalled', () => store.markInstalled());

await store.initialize();

createApp(App).use(pinia).mount('#app');
