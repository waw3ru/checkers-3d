<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { RefreshCw, X } from '@lucide/vue';
import type { CheckersUserSettings, GameState } from '@checkers/core';
import { useGameStore } from './stores/game';
import InstallPrompt from './components/InstallPrompt.vue';
import UpdatePrompt from './components/UpdatePrompt.vue';

type CheckersElement = HTMLElement & {
  userSettings: CheckersUserSettings | null;
  gameState: GameState | null;
};

const store = useGameStore();
const gameElement = ref<CheckersElement | null>(null);

function syncElementProperties(): void {
  if (!gameElement.value) return;
  gameElement.value.userSettings = store.userSettings;
  gameElement.value.gameState = store.gameState;
}

watch(() => store.userSettings, syncElementProperties);
watch(() => store.gameState, syncElementProperties);

onMounted(syncElementProperties);

function onComponentReady(): void {
  const splash = document.getElementById('startup-screen');
  if (!splash) return;
  splash.classList.add('is-hidden');
  splash.setAttribute('aria-hidden', 'true');
  window.setTimeout(() => splash.remove(), 300);
}

function onStateChange(event: Event): void {
  store.handleStateChange(event);
}

function onSettingsChange(event: Event): void {
  store.handleSettingsChange(event);
}
</script>

<template>
  <main class="viewport">
    <checkers-3d
      ref="gameElement"
      class="lit-game"
      @component-ready="onComponentReady"
      @state-change="onStateChange"
      @settings-change="onSettingsChange"
    ></checkers-3d>

    <div class="floating-status">
      <button
        v-if="store.swUpdateAvailable"
        type="button"
        class="status-chip update"
        @click="store.showSWUpdatePopup"
      >
        <RefreshCw :size="14" /> Update available
      </button>
    </div>

    <div v-if="store.toast" class="app-toast" :class="store.toast.kind" role="status">
      <span>{{ store.toast.message }}</span>
      <button type="button" aria-label="Dismiss notification" @click="store.dismissToast">
        <X :size="15" />
      </button>
    </div>

    <InstallPrompt />
    <UpdatePrompt />
  </main>
</template>

<style scoped lang="scss">
@use './styles/variables' as v;
@use './styles/mixins' as m;

.viewport {
  position: relative;
  width: 100vw;
  height: 100dvh;
  overflow: hidden;
  background: v.$color-bg;
}

.lit-game {
  display: block;
  width: 100%;
  height: 100%;
}

.floating-status {
  position: absolute;
  top: 1rem;
  left: 1rem;
  z-index: 5;
  display: flex;
  gap: 0.5rem;
  pointer-events: none;

  .status-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.38rem 0.7rem;
    font-size: 0.74rem;
    font-weight: 650;
    @include m.panel;
    border-radius: 999px;
    pointer-events: auto;

    &.update {
      color: #17140c;
      background: v.$color-accent;
      border-color: v.$color-accent;
      cursor: pointer;
    }
  }
}

.app-toast {
  position: absolute;
  left: 50%;
  bottom: 1rem;
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  max-width: min(560px, 90%);
  padding: 0.6rem 0.8rem;
  transform: translateX(-50%);
  font-size: 0.78rem;
  line-height: 1.45;
  background: rgba(10, 14, 20, 0.95);
  border: 1px solid v.$color-border;
  border-radius: v.$radius-sm;
  box-shadow: v.$shadow-panel;

  &.error {
    color: v.$color-danger;
    border-color: rgba(255, 138, 122, 0.55);
  }

  &.info {
    color: v.$color-success;
    border-color: rgba(110, 242, 194, 0.45);
  }

  button {
    display: grid;
    place-items: center;
    padding: 0.15rem;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }
}
</style>
