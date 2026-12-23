import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { registerSW } from 'virtual:pwa-register';
import '@checkers/lit-component';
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

try {
  await store.initialize();
} catch (error) {
  store.showToast(
    error instanceof Error ? `Saved data could not be restored: ${error.message}` : 'Saved data could not be restored.',
    'error',
  );
}

createApp(App).use(pinia).mount('#app');
