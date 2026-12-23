import { defineStore } from 'pinia';
import { computed, reactive, ref, shallowRef } from 'vue';
import {
  AIService,
  CheckersEngine,
  ThreeSceneManager,
  applyMove,
  cloneState,
  createInitialState,
  defaultModelFor,
  getLegalMoves,
  moveToNotation,
  squareEquals,
} from '@checkers/core';
import type {
  AIProvider,
  BoardTheme,
  GameState,
  Move,
  PiecePalette,
  Square,
} from '@checkers/core';

const SETTINGS_KEY = 'checkers3d:vue:settings';

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let installDismissed = false;

export interface MoveLogEntry {
  number: number;
  player: 'black' | 'white';
  notation: string;
  isCapture: boolean;
  promotes: boolean;
}

export const useGameStore = defineStore('game', () => {
  // The rules engine is kept outside Vue's reactivity graph; we publish plain
  // immutable GameState snapshots via `state` so Pinia/Vue stay reactive.
  const engine = new CheckersEngine(createInitialState());
  const state = ref<GameState>(cloneState(engine.state));
  const snapshots = ref<GameState[]>([]);

  const selected = ref<Square | null>(null);
  const isAnimating = ref(false);
  const aiThinking = ref(false);
  const lastReasoning = ref('');
  const toast = ref<{ message: string; kind: 'error' | 'info' } | null>(null);
  const isOnline = ref(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const offlineReady = ref(false);
  const swUpdateAvailable = ref(false);
  const canInstall = ref(false);
  const installPopupOpen = ref(false);
  const isInstalled = ref(
    typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true),
  );
  let swUpdater: ((reload: boolean) => Promise<void>) | null = null;

  const mode = ref<'human' | 'ai'>('human');
  const theme = ref<BoardTheme>('wood');
  const palette = ref<PiecePalette>('obsidian-crimson');
  const aiSettings = reactive<{
    provider: AIProvider;
    model: string;
    apiKey: string;
    rememberKey: boolean;
  }>({
    provider: 'gemini',
    model: defaultModelFor('gemini'),
    apiKey: '',
    rememberKey: false,
  });

  // shallowRef avoids deep-proxying Three.js objects (which breaks WebGL state).
  const scene = shallowRef<ThreeSceneManager | null>(null);
  let toastTimer: number | undefined;
  let aiScheduledForPly = -1;

  // -------------------------------------------------------------------------
  // Getters
  // -------------------------------------------------------------------------

  const turn = computed(() => state.value.turn);
  const status = computed(() => state.value.status);
  const winner = computed(() => state.value.winner);
  const lastMove = computed(() => state.value.lastMove);
  const allLegalMoves = computed(() => getLegalMoves(state.value));
  const selectedMoves = computed(() =>
    selected.value ? allLegalMoves.value.filter((move) => squareEquals(move.from, selected.value!)) : [],
  );
  const isAITurn = computed(
    () => mode.value === 'ai' && status.value === 'playing' && turn.value === 'white',
  );
  const canUndo = computed(
    () => snapshots.value.length > 0 && !isAnimating.value && !aiThinking.value,
  );
  const moveLog = computed<MoveLogEntry[]>(() =>
    state.value.moves.map((move, index) => ({
      number: Math.floor(index / 2) + 1,
      player: move.player,
      notation: moveToNotation(move),
      isCapture: move.isCapture,
      promotes: move.promotes,
    })),
  );

  // -------------------------------------------------------------------------
  // Settings & persistence
  // -------------------------------------------------------------------------

  function loadSettings(): void {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed.mode === 'human' || parsed.mode === 'ai') mode.value = parsed.mode;
        if (parsed.provider === 'gemini' || parsed.provider === 'openai' || parsed.provider === 'claude') {
          aiSettings.provider = parsed.provider;
        }
        if (typeof parsed.model === 'string' && parsed.model.trim()) aiSettings.model = parsed.model;
        if (parsed.theme === 'wood' || parsed.theme === 'marble') theme.value = parsed.theme;
        aiSettings.rememberKey = parsed.rememberKey === true;
        if (aiSettings.rememberKey && typeof parsed.apiKey === 'string') {
          aiSettings.apiKey = parsed.apiKey;
        }
      }
    } catch {
      // Ignore corrupt or unavailable localStorage.
    }
    if (!aiSettings.model.trim()) aiSettings.model = defaultModelFor(aiSettings.provider);
  }

  function persistSettings(): void {
    try {
      if (aiSettings.rememberKey) {
        localStorage.setItem(
          SETTINGS_KEY,
          JSON.stringify({
            mode: mode.value,
            provider: aiSettings.provider,
            model: aiSettings.model,
            apiKey: aiSettings.apiKey,
            rememberKey: true,
            theme: theme.value,
          }),
        );
      } else {
        // Turning persistence off immediately removes the stored key.
        localStorage.removeItem(SETTINGS_KEY);
      }
    } catch {
      // Storage may be disabled; in-memory settings continue to work.
    }
  }

  function setOfflineReady(ready: boolean): void {
    offlineReady.value = ready;
    if (ready) showToast('App cached — Human vs. Human is fully playable offline.', 'info');
  }

  function setSWUpdate(updater: ((reload: boolean) => Promise<void>) | null): void {
    swUpdater = updater;
    swUpdateAvailable.value = updater !== null;
  }

  async function applySWUpdate(): Promise<void> {
    if (!swUpdater) return;
    await swUpdater(true);
  }

  function setInstallPrompt(event: BeforeInstallPromptEvent): void {
    deferredInstallPrompt = event;
    canInstall.value = true;
    if (!installDismissed && !isInstalled.value) installPopupOpen.value = true;
  }

  function showInstallPrompt(): void {
    if (canInstall.value && !isInstalled.value) installPopupOpen.value = true;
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
    } catch {
      showToast('The install prompt could not be opened.', 'error');
    }
  }

  function markInstalled(): void {
    deferredInstallPrompt = null;
    canInstall.value = false;
    installPopupOpen.value = false;
    isInstalled.value = true;
  }

  function setProvider(provider: AIProvider): void {
    aiSettings.provider = provider;
    aiSettings.model = defaultModelFor(provider);
    persistSettings();
  }

  function setMode(nextMode: 'human' | 'ai'): void {
    mode.value = nextMode;
    persistSettings();
    maybeRunAI();
  }

  function setTheme(nextTheme: BoardTheme): void {
    theme.value = nextTheme;
    scene.value?.setTheme(nextTheme);
    persistSettings();
  }

  // -------------------------------------------------------------------------
  // Scene bridge & highlights
  // -------------------------------------------------------------------------

  function registerScene(manager: ThreeSceneManager | null): void {
    scene.value = manager;
    if (manager) manager.syncBoard(state.value);
    refreshHighlights();
    maybeRunAI();
  }

  function refreshHighlights(): void {
    scene.value?.setHighlights({
      selected: selected.value,
      legalTargets: selectedMoves.value,
      lastMove: state.value.lastMove,
    });
  }

  // -------------------------------------------------------------------------
  // Gameplay
  // -------------------------------------------------------------------------

  function showToast(message: string, kind: 'error' | 'info' = 'info'): void {
    toast.value = { message, kind };
    if (toastTimer !== undefined) clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.value = null;
    }, 6000);
  }

  function dismissToast(): void {
    toast.value = null;
    if (toastTimer !== undefined) clearTimeout(toastTimer);
  }

  async function handleSquareClick(square: Square): Promise<void> {
    if (isAnimating.value || aiThinking.value || status.value !== 'playing') return;
    if (isAITurn.value) return;

    const candidates = selected.value
      ? allLegalMoves.value.filter((move) => squareEquals(move.from, selected.value!))
      : [];
    const chosen = candidates.find((move) => squareEquals(move.to, square));
    if (chosen) {
      await commitMove(chosen);
      return;
    }

    const piece = state.value.board[square.row][square.col];
    selected.value = piece && piece.player === turn.value ? square : null;
    refreshHighlights();
  }

  async function commitMove(move: Move): Promise<void> {
    if (isAnimating.value || status.value !== 'playing') return;
    isAnimating.value = true;
    selected.value = null;
    refreshHighlights();

    try {
      await scene.value?.animateMove(move);
      snapshots.value = [...snapshots.value, cloneState(state.value)];
      engine.loadState(state.value);
      state.value = applyMove(state.value, move);
      refreshHighlights();
      void scene.value?.setTurnPlayer(state.value.turn);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not complete the move.', 'error');
    } finally {
      isAnimating.value = false;
    }
    maybeRunAI();
  }

  function maybeRunAI(): void {
    if (!isAITurn.value) return;
    if (aiThinking.value || isAnimating.value || aiScheduledForPly === state.value.plies) return;
    aiScheduledForPly = state.value.plies;
    void runAITurn();
  }

  async function runAITurn(): Promise<void> {
    const legal = allLegalMoves.value;
    if (legal.length === 0) return;

    aiThinking.value = true;
    const result = await new AIService().chooseMove(state.value, legal, {
      provider: aiSettings.provider,
      model: aiSettings.model.trim() || defaultModelFor(aiSettings.provider),
      apiKey: aiSettings.apiKey,
    });
    aiThinking.value = false;
    lastReasoning.value = `${result.reasoning} (${moveToNotation(result.move)})`;

    if (result.error) {
      showToast(
        result.usedFallback
          ? `AI fallback (${result.attempts} attempts): ${result.error}`
          : `AI error: ${result.error}`,
        'error',
      );
    }
    await commitMove(result.move);
  }

  function startNewGame(): void {
    aiScheduledForPly = -1;
    engine.reset();
    state.value = cloneState(engine.state);
    snapshots.value = [];
    selected.value = null;
    lastReasoning.value = '';
    toast.value = null;
    scene.value?.syncBoard(state.value);
    refreshHighlights();
  }

  function undoMove(): void {
    if (!canUndo.value) return;
    const remaining = [...snapshots.value];
    if (mode.value === 'ai') {
      // In AI mode rewind to the previous human turn instead of handing the
      // move straight back to the AI.
      while (remaining.length > 0 && remaining[remaining.length - 1].turn !== 'black') {
        remaining.pop();
      }
    }
    const previous = remaining.pop();
    if (!previous) return;
    snapshots.value = remaining;
    aiScheduledForPly = -1;
    state.value = previous;
    engine.loadState(previous);
    selected.value = null;
    scene.value?.syncBoard(previous);
    refreshHighlights();
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      isOnline.value = true;
    });
    window.addEventListener('offline', () => {
      isOnline.value = false;
      if (mode.value === 'ai') {
        showToast('You are offline: AI is unavailable. Human vs. Human still works.', 'error');
      }
    });
  }

  loadSettings();

  return {
    // state
    state,
    selected,
    isAnimating,
    aiThinking,
    lastReasoning,
    toast,
    isOnline,
    offlineReady,
    swUpdateAvailable,
    canInstall,
    installPopupOpen,
    isInstalled,
    mode,
    theme,
    palette,
    aiSettings,
    // getters
    turn,
    status,
    winner,
    lastMove,
    allLegalMoves,
    selectedMoves,
    isAITurn,
    canUndo,
    moveLog,
    // actions
    loadSettings,
    persistSettings,
    setProvider,
    setMode,
    setTheme,
    registerScene,
    refreshHighlights,
    showToast,
    dismissToast,
    setOfflineReady,
    setSWUpdate,
    applySWUpdate,
    setInstallPrompt,
    showInstallPrompt,
    dismissInstallPrompt,
    installGame,
    markInstalled,
    handleSquareClick,
    commitMove,
    maybeRunAI,
    runAITurn,
    startNewGame,
    undoMove,
  };
});
