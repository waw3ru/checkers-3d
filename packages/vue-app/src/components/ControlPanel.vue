<script setup lang="ts">
import { computed } from 'vue';
import {
  Bot,
  Download,
  Hammer,
  Palette,
  Plus,
  RotateCcw,
  Settings2,
  Users,
  WifiOff,
} from '@lucide/vue';
import { AI_PROVIDER_LABELS } from '@checkers/core';
import type { BoardTheme } from '@checkers/core';
import { useGameStore } from '../stores/game';

const emit = defineEmits<{ 'open-settings': [] }>();
const store = useGameStore();

const turnText = computed(() => {
  if (store.status === 'draw') return 'Draw';
  if (store.winner) return `${store.winner === 'black' ? 'Obsidian' : 'Ivory'} wins`;
  if (store.isAITurn) return `AI (${store.aiSettings.provider}) thinking`;
  return `${store.turn === 'black' ? 'Obsidian' : 'Ivory'} to move`;
});

const themes: Array<{ value: BoardTheme; label: string }> = [
  { value: 'wood', label: 'Walnut wood' },
  { value: 'marble', label: 'Charcoal marble' },
];

function onThemeChange(event: Event): void {
  store.setTheme((event.target as HTMLSelectElement).value as BoardTheme);
}
</script>

<template>
  <section class="control-tab">
    <div class="turn-banner" :class="{ finished: store.status !== 'playing' }">
      <span class="turn-label">{{ turnText }}</span>
      <span class="turn-meta">Move {{ store.state.plies + 1 }}</span>
    </div>

    <div class="field">
      <span class="field-label" style="margin-bottom: 10px">Game mode</span>
      <div class="mode-switch" role="group" aria-label="Game mode">
        <button
          type="button"
          :class="{ active: store.mode === 'human' }"
          @click="store.setMode('human')"
        >
          <Users :size="15" />
          Human vs. Human
        </button>
        <button
          type="button"
          :class="{ active: store.mode === 'ai' }"
          @click="store.setMode('ai')"
        >
          <Bot :size="15" />
          Human vs. AI
        </button>
      </div>
    </div>

    <div class="button-row">
      <button type="button" class="primary" @click="store.startNewGame">
        <Plus :size="15" />
        New game
      </button>
      <button type="button" :disabled="!store.canUndo" @click="store.undoMove">
        <RotateCcw :size="15" />
        Undo
      </button>
    </div>

    <label class="field">
      <span class="field-label" style="margin-bottom: 10px"><Palette :size="14" /> Board theme</span>
      <select :value="store.theme" @change="onThemeChange">
        <option v-for="item in themes" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>
    </label>

    <div v-if="!store.isOnline" class="offline-card">
      <div class="offline-head"><WifiOff :size="15" /> Offline — ready to play</div>
      <p>Local Human vs. Human needs no network. AI moves require a connection.</p>
      <button v-if="store.mode === 'ai'" type="button" @click="store.setMode('human')">
        Switch to Human vs. Human
      </button>
    </div>

    <div v-if="store.mode === 'ai'" class="ai-card">
      <div class="ai-meta">
        <span class="dot" :class="{ active: store.aiThinking }"></span>
        <strong>{{ AI_PROVIDER_LABELS[store.aiSettings.provider] }}</strong>
        <code>{{ store.aiSettings.model }}</code>
      </div>
      <p v-if="store.aiSettings.apiKey" class="key-state configured">API key configured</p>
      <p v-else class="key-state missing">No API key — set one in the Settings tab</p>
      <p v-if="store.lastReasoning" class="reasoning">{{ store.lastReasoning }}</p>
      <button type="button" class="settings-link" @click="emit('open-settings')">
        <Settings2 :size="14" />
        Configure AI settings
      </button>
    </div>

    <button
      v-if="store.canInstall && !store.isInstalled"
      type="button"
      class="install-link"
      @click="store.showInstallPrompt()"
    >
      <Download :size="14" />
      Install game on this device
    </button>

    <p class="help">
      <Hammer :size="13" />
      Drag to orbit, scroll to zoom. Click a piece, then a glowing ring to move. Captures are
      mandatory and multi-jumps play automatically.
    </p>
  </section>
</template>

<style scoped lang="scss">
@use '../styles/variables' as v;
@use '../styles/mixins' as m;

.control-tab {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.turn-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.7rem 0.85rem;
  background: rgba(227, 184, 92, 0.12);
  border: 1px solid v.$color-border-strong;
  border-radius: v.$radius-sm;

  &.finished {
    background: rgba(110, 242, 194, 0.12);
    border-color: rgba(110, 242, 194, 0.45);
  }

  .turn-label {
    font-size: 0.88rem;
    font-weight: 700;
    color: v.$color-accent;
  }

  &.finished .turn-label {
    color: v.$color-success;
  }

  .turn-meta {
    font-size: 0.74rem;
    color: v.$color-muted;
  }
}

.field {
  @include m.label;

  .field-label {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }

  select {
    @include m.input;
  }
}

.mode-switch {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.35rem;
  padding: 0.25rem;
  background: rgba(0, 0, 0, 0.28);
  border: 1px solid v.$color-border;
  border-radius: v.$radius-sm;

  button {
    @include m.button;
    justify-content: center;
    gap: 0.35rem;
    padding: 0.5rem 0.35rem;
    font-size: 0.76rem;
    background: transparent;
    border-color: transparent;

    &.active {
      color: #17140c;
      background: v.$color-accent;
      border-color: v.$color-accent;
    }
  }
}

.button-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;

  .primary {
    @include m.button-primary;
  }

  button:not(.primary) {
    @include m.button;
  }
}

.offline-card {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.75rem;
  color: v.$color-info;
  background: rgba(142, 197, 255, 0.07);
  border: 1px solid rgba(142, 197, 255, 0.32);
  border-radius: v.$radius-sm;

  .offline-head {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.8rem;
    font-weight: 650;
  }

  p {
    margin: 0;
    font-size: 0.74rem;
    line-height: 1.45;
    color: v.$color-muted;
  }

  button {
    @include m.button;
    align-self: flex-start;
    padding: 0.35rem 0.6rem;
    font-size: 0.74rem;
  }
}

.ai-card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid v.$color-border;
  border-radius: v.$radius-sm;

  .ai-meta {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.8rem;

    code {
      margin-left: auto;
      font-family: v.$font-mono;
      font-size: 0.7rem;
      color: v.$color-muted;
    }
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: v.$color-muted;

    &.active {
      background: v.$color-accent;
      box-shadow: 0 0 10px v.$color-accent;
    }
  }

  .key-state {
    margin: 0;
    font-size: 0.74rem;

    &.configured {
      color: v.$color-success;
    }

    &.missing {
      color: v.$color-danger;
    }
  }

  .reasoning {
    margin: 0;
    padding: 0.5rem;
    font-size: 0.74rem;
    line-height: 1.45;
    color: v.$color-muted;
    background: rgba(0, 0, 0, 0.25);
    border-radius: 6px;
  }

  .settings-link {
    @include m.button;
    align-self: flex-start;
    gap: 0.35rem;
    padding: 0.35rem 0.6rem;
    font-size: 0.74rem;
  }
}

.install-link {
  @include m.button-primary;
  gap: 0.4rem;
  align-self: flex-start;
  padding: 0.45rem 0.75rem;
  font-size: 0.76rem;
}

.help {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  margin: 0;
  font-size: 0.74rem;
  line-height: 1.55;
  color: v.$color-muted;

  svg {
    flex: 0 0 auto;
    margin-top: 0.1rem;
  }
}
</style>
