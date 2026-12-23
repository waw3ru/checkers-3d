import { defineStore } from 'pinia';
import { ref, shallowRef } from 'vue';
import {
  DEFAULT_RULES,
  cloneState,
  defaultModelFor,
  normalizeRules,
} from '@checkers/core';
import type {
  AIProvider,
  CheckersUserSettings,
  GameState,
} from '@checkers/core';
import {
  clearSavedGame,
  loadSavedGame,
  loadSavedSettings,
  saveGameState,
  saveUserSettings,
} from '../db/persistence';

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let installDismissed = false;

const INITIAL_SETTINGS: CheckersUserSettings = {
  mode: 'human',
  provider: 'gemini',
  model: defaultModelFor('gemini'),
  apiKey: '',
  rememberKey: false,
  theme: 'wood',
  palette: 'obsidian-crimson',
  rules: { ...DEFAULT_RULES },
};

function isProvider(value: unknown): value is AIProvider {
  return value === 'gemini' || value === 'openai' || value === 'claude';
}

function normalizeSettings(
  input: Partial<CheckersUserSettings>,
  restoreSavedKey = false,
): CheckersUserSettings {
  const rememberKey = input.rememberKey === true;
  const provider = isProvider(input.provider) ? input.provider : INITIAL_SETTINGS.provider;
  return {
    mode: input.mode === 'ai' ? 'ai' : 'human',
    provider,
    model:
      typeof input.model === 'string' && input.model.trim()
        ? input.model.trim()
        : defaultModelFor(provider),
    apiKey:
      typeof input.apiKey === 'string' && (!restoreSavedKey || rememberKey) ? input.apiKey : '',
    rememberKey,
    theme: input.theme === 'marble' ? 'marble' : 'wood',
    palette: input.palette === 'obsidian-ivory' ? 'obsidian-ivory' : 'obsidian-crimson',
    rules: normalizeRules(input.rules),
  };
}

function isRestorableGame(value: GameState | null): value is GameState {
  return Boolean(
    value &&
      value.status === 'playing' &&
      value.plies > 0 &&
      Array.isArray(value.board) &&
      value.board.length === 8 &&
      value.board.every((row) => Array.isArray(row) && row.length === 8) &&
      Array.isArray(value.moves),
  );
}

export const useGameStore = defineStore('game', () => {
  const userSettings = shallowRef<CheckersUserSettings>({ ...INITIAL_SETTINGS });
  const gameState = shallowRef<GameState | null>(null);
  const toast = ref<{ message: string; kind: 'error' | 'info' } | null>(null);
  const isOnline = ref(typeof navigator === 'undefined' ? true : navigator.onLine);
  const offlineReady = ref(false);
  const swUpdateAvailable = ref(false);
  const swUpdatePopupOpen = ref(false);
  const canInstall = ref(false);
  const installPopupOpen = ref(false);
  const isInstalled = ref(
    typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true),
  );
  let swUpdater: ((reload: boolean) => Promise<void>) | null = null;
  let toastTimer: number | undefined;

  async function initialize(): Promise<void> {
    const savedSettings = await loadSavedSettings();
    if (savedSettings) userSettings.value = normalizeSettings(savedSettings, true);

    const savedGame = await loadSavedGame();
    if (isRestorableGame(savedGame)) {
      gameState.value = cloneState(savedGame);
    } else if (savedGame) {
      await clearSavedGame();
    }
  }

  async function persistSettings(): Promise<void> {
    const settings = userSettings.value;
    await saveUserSettings({
      ...settings,
      apiKey: settings.rememberKey ? settings.apiKey : '',
      rules: settings.rules ? { ...settings.rules } : { ...DEFAULT_RULES },
    });
  }

  async function setGameState(state: GameState): Promise<void> {
    gameState.value = cloneState(state);
    if (state.status !== 'playing' || state.plies === 0) {
      await clearSavedGame();
    } else {
      await saveGameState(state);
    }
  }

  function handleStateChange(event: Event): void {
    if (!(event instanceof CustomEvent)) return;
    const state = (event as CustomEvent<{ state?: GameState }>).detail?.state;
    if (state) void setGameState(state);
  }

  function handleSettingsChange(event: Event): void {
    if (!(event instanceof CustomEvent)) return;
    const settings = (event as CustomEvent<{ settings?: CheckersUserSettings }>).detail?.settings;
    if (!settings) return;
    userSettings.value = normalizeSettings(settings);
    void persistSettings();
  }

  function showToast(message: string, kind: 'error' | 'info' = 'info'): void {
    toast.value = { message, kind };
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.value = null;
    }, 6000);
  }

  function dismissToast(): void {
    toast.value = null;
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  }

  function setOfflineReady(ready: boolean): void {
    offlineReady.value = ready;
    if (ready) showToast('App cached — Human vs. Human is fully playable offline.', 'info');
  }

  function setSWUpdate(updater: ((reload: boolean) => Promise<void>) | null): void {
    swUpdater = updater;
    swUpdateAvailable.value = updater !== null;
    if (updater) {
      swUpdatePopupOpen.value = true;
      installPopupOpen.value = false;
    }
  }

  function showSWUpdatePopup(): void {
    if (swUpdateAvailable.value) swUpdatePopupOpen.value = true;
  }

  function dismissSWUpdatePopup(): void {
    swUpdatePopupOpen.value = false;
  }

  async function applySWUpdate(): Promise<void> {
    if (!swUpdater) return;
    swUpdatePopupOpen.value = false;
    await swUpdater(true);
  }

  function setInstallPrompt(event: BeforeInstallPromptEvent): void {
    deferredInstallPrompt = event;
    canInstall.value = true;
    if (!installDismissed && !isInstalled.value && !swUpdatePopupOpen.value) installPopupOpen.value = true;
  }

  function dismissInstallPrompt(): void {
    installDismissed = true;
    installPopupOpen.value = false;
  }

  async function installGame(): Promise<void> {
    const event = deferredInstallPrompt;
    if (!event) return;
    deferredInstallPrompt = null;
    installPopupOpen.value = false;
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === 'accepted') isInstalled.value = true;
      else installDismissed = true;
    } catch (error) {
      showToast(
        error instanceof Error ? `The install prompt could not be opened: ${error.message}` : 'The install prompt could not be opened.',
        'error',
      );
    }
  }

  function markInstalled(): void {
    deferredInstallPrompt = null;
    canInstall.value = false;
    installPopupOpen.value = false;
    isInstalled.value = true;
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      isOnline.value = true;
    });
    window.addEventListener('offline', () => {
      isOnline.value = false;
      if (userSettings.value.mode === 'ai') {
        showToast('You are offline: AI is unavailable. Human vs. Human still works.', 'error');
      }
    });
  }

  return {
    userSettings,
    gameState,
    toast,
    isOnline,
    offlineReady,
    swUpdateAvailable,
    swUpdatePopupOpen,
    canInstall,
    installPopupOpen,
    isInstalled,
    initialize,
    persistSettings,
    setGameState,
    handleStateChange,
    handleSettingsChange,
    showToast,
    dismissToast,
    setOfflineReady,
    setSWUpdate,
    showSWUpdatePopup,
    dismissSWUpdatePopup,
    applySWUpdate,
    setInstallPrompt,
    dismissInstallPrompt,
    installGame,
    markInstalled,
  };
});
