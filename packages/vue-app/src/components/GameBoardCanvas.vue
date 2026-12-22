<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Bot, LoaderCircle, RotateCcw, X } from '@lucide/vue';
import { ThreeSceneManager } from '@checkers/core';
import { useGameStore } from '../stores/game';

const store = useGameStore();
const host = ref<HTMLDivElement | null>(null);
let manager: ThreeSceneManager | null = null;

onMounted(() => {
  if (!host.value) return;
  // ThreeSceneManager owns the WebGL canvas, raycasting, animation loop,
  // turn-based camera orientation and disposal.
  manager = new ThreeSceneManager({
    container: host.value,
    theme: store.theme,
    palette: store.palette,
    onSquareClick: (square) => void store.handleSquareClick(square),
  });
  store.registerScene(manager);
});

watch(
  () => store.theme,
  (theme) => manager?.setTheme(theme),
);

onBeforeUnmount(() => {
  store.registerScene(null);
  manager?.dispose();
  manager = null;
});
</script>

<template>
  <div class="board-shell">
    <div ref="host" class="canvas-host" aria-label="Interactive 3D checkers board"></div>

    <div class="status-chips">
      <span v-if="store.isAnimating" class="chip"><LoaderCircle :size="14" /> Animating…</span>
      <span v-if="store.aiThinking" class="chip thinking"><Bot :size="14" /> AI thinking…</span>
    </div>

    <div v-if="store.toast" class="toast" :class="store.toast.kind" role="status">
      <span>{{ store.toast.message }}</span>
      <button type="button" aria-label="Dismiss notification" @click="store.dismissToast">
        <X :size="15" />
      </button>
    </div>

    <div v-if="store.status !== 'playing'" class="game-over">
      <h2>{{ store.status === 'draw' ? 'Draw' : `${store.winner === 'black' ? 'Obsidian' : 'Ivory'} wins` }}</h2>
      <p>{{ store.status === 'draw' ? 'No progress after 40 moves per side.' : 'No legal moves remain for the opponent.' }}</p>
      <button type="button" class="restart" @click="store.startNewGame">
        <RotateCcw :size="15" /> Play again
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '../styles/variables' as v;
@use '../styles/mixins' as m;

.board-shell {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.canvas-host {
  width: 100%;
  height: 100%;
  cursor: pointer;
}

.status-chips {
  position: absolute;
  top: 1rem;
  right: 1rem;
  display: flex;
  gap: 0.5rem;
  pointer-events: none;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.36rem 0.7rem;
  font-size: 0.74rem;
  font-weight: 600;
  color: v.$color-text;
  background: rgba(12, 16, 24, 0.86);
  border: 1px solid v.$color-border;
  border-radius: 999px;
  backdrop-filter: blur(8px);

  &.thinking {
    color: v.$color-accent;
    border-color: v.$color-border-strong;
  }
}

.toast {
  position: absolute;
  left: 50%;
  bottom: 5rem;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 0.75rem;
  max-width: min(560px, 90%);
  padding: 0.6rem 0.8rem;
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

.game-over {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(320px, 85%);
  padding: 1.5rem;
  text-align: center;
  @include m.panel;

  h2 {
    margin: 0 0 0.4rem;
    font-size: 1.4rem;
    color: v.$color-accent;
  }

  p {
    margin: 0 0 1rem;
    font-size: 0.82rem;
    color: v.$color-muted;
  }

  .restart {
    @include m.button-primary;
  }
}
</style>
