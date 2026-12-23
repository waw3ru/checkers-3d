<script setup lang="ts">
import { ref } from 'vue';
import { RefreshCw, SlidersHorizontal, WifiOff } from '@lucide/vue';
import { useGameStore } from './stores/game';
import GameBoardCanvas from './components/GameBoardCanvas.vue';
import GamePanel from './components/GamePanel.vue';
import InstallPrompt from './components/InstallPrompt.vue';
import UpdatePrompt from './components/UpdatePrompt.vue';

const panelOpen = ref(false);
const settingsTab = ref<'controls' | 'history' | 'settings' | 'docs'>('controls');
const store = useGameStore();

function openPanel(tab: 'controls' | 'history' | 'settings' | 'docs' = 'controls'): void {
  settingsTab.value = tab;
  panelOpen.value = true;
}
</script>

<template>
  <main class="viewport">
    <GameBoardCanvas />

    <div class="floating-status">
      <span v-if="!store.isOnline" class="status-chip offline">
        <WifiOff :size="14" /> Offline
      </span>
      <button v-if="store.swUpdateAvailable" type="button" class="status-chip update" @click="store.showSWUpdatePopup">
        <RefreshCw :size="14" /> Update available
      </button>
    </div>

    <button
      type="button"
      class="fab"
      aria-label="Open game panel"
      title="Game controls, history & settings"
      @click="openPanel('controls')"
    >
      <SlidersHorizontal :size="22" />
      <span>Menu</span>
    </button>

    <GamePanel
      :open="panelOpen"
      :initial-tab="settingsTab"
      @close="panelOpen = false"
    />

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
    border-radius: 999px;
    @include m.panel;
    border-radius: 999px;
    pointer-events: auto;

    &.offline {
      color: v.$color-info;
      border-color: rgba(142, 197, 255, 0.4);
    }

    &.update {
      color: #17140c;
      background: v.$color-accent;
      border-color: v.$color-accent;
      cursor: pointer;
    }
  }
}

.fab {
  position: absolute;
  right: 1.35rem;
  bottom: 1.35rem;
  z-index: 10;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.75rem 1.05rem;
  color: #17140c;
  background: linear-gradient(135deg, #f3cf80, v.$color-accent);
  border: 1px solid #f7dc9c;
  border-radius: 999px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45), 0 0 0 4px rgba(227, 184, 92, 0.12);
  font-family: inherit;
  font-size: 0.84rem;
  font-weight: 750;
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 16px 38px rgba(0, 0, 0, 0.5), 0 0 0 6px rgba(227, 184, 92, 0.18);
  }

  &:active {
    transform: translateY(0);
  }
}
</style>
