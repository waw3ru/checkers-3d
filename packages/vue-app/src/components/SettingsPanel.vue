<script setup lang="ts">
import { ref, watch } from 'vue';
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2 } from '@lucide/vue';
import { AI_MODEL_PRESETS, AI_PROVIDER_LABELS } from '@checkers/core';
import type { AIProvider } from '@checkers/core';
import { useGameStore } from '../stores/game';

const store = useGameStore();
const showKey = ref(false);

watch(
  () => store.aiSettings.rememberKey,
  () => store.persistSettings(),
);

function onModeChange(event: Event): void {
  store.setMode((event.target as HTMLSelectElement).value as 'human' | 'ai');
}

function onProviderChange(event: Event): void {
  store.setProvider((event.target as HTMLSelectElement).value as AIProvider);
}

function clearKey(): void {
  store.aiSettings.apiKey = '';
  store.persistSettings();
}
</script>

<template>
  <section class="settings-tab">
    <label class="field">
      <span style="margin-bottom: 10px"><KeyRound :size="14" /> Game mode</span>
      <select :value="store.mode" @change="onModeChange">
        <option value="human">Human vs. Human (local &amp; offline)</option>
        <option value="ai">Human vs. AI (you play Obsidian / black)</option>
      </select>
    </label>

    <div class="grid">
      <label class="field">
        <span style="margin-bottom: 10px">AI provider</span>
        <select :value="store.aiSettings.provider" @change="onProviderChange">
          <option v-for="(label, id) in AI_PROVIDER_LABELS" :key="id" :value="id">{{ label }}</option>
        </select>
      </label>

      <label class="field">
        <span style="margin-bottom: 10px">Model ID</span>
        <input
          v-model="store.aiSettings.model"
          type="text"
          list="model-presets"
          placeholder="Enter any model ID"
          @change="store.persistSettings()"
        />
        <datalist id="model-presets">
          <option v-for="model in AI_MODEL_PRESETS[store.aiSettings.provider]" :key="model" :value="model" />
        </datalist>
      </label>
    </div>

    <label class="field">
      <span style="margin-bottom: 10px">API key</span>
      <div class="key-row">
        <input
          v-model="store.aiSettings.apiKey"
          :type="showKey ? 'text' : 'password'"
          autocomplete="off"
          :placeholder="`Paste your own ${AI_PROVIDER_LABELS[store.aiSettings.provider]} API key`"
          @change="store.persistSettings()"
        />
        <button type="button" :aria-label="showKey ? 'Hide key' : 'Show key'" @click="showKey = !showKey">
          <EyeOff v-if="showKey" :size="15" />
          <Eye v-else :size="15" />
        </button>
        <button type="button" aria-label="Clear key" @click="clearKey">
          <Trash2 :size="15" />
        </button>
      </div>
    </label>

    <label class="checkbox">
      <input v-model="store.aiSettings.rememberKey" type="checkbox" />
      <span>
        Remember settings &amp; API key in browser localStorage
        <small>When off, the key stays in memory only and is cleared on reload.</small>
      </span>
    </label>

    <p class="security-note">
      <ShieldCheck :size="15" />
      Keys are sent directly from your browser to the selected provider and are never
      hardcoded, logged, or stored on any server.
    </p>
  </section>
</template>

<style scoped lang="scss">
@use '../styles/variables' as v;
@use '../styles/mixins' as m;

.settings-tab {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.field {
  @include m.label;

  span {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }

  select,
  input[type='text'],
  input[type='password'] {
    @include m.input;
  }
}

.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.8rem;

  @media (max-width: 460px) {
    grid-template-columns: 1fr;
  }
}

.key-row {
  display: flex;
  gap: 0.4rem;

  button {
    @include m.button;
    flex: 0 0 auto;
    padding: 0.55rem 0.65rem;
  }
}

.checkbox {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  font-size: 0.82rem;
  color: v.$color-text;
  cursor: pointer;

  input {
    margin-top: 0.15rem;
    accent-color: v.$color-accent;
  }

  small {
    display: block;
    margin-top: 0.2rem;
    color: v.$color-muted;
    font-size: 0.72rem;
  }
}

.security-note {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  margin: 0;
  padding: 0.65rem 0.8rem;
  font-size: 0.74rem;
  line-height: 1.5;
  color: v.$color-info;
  background: rgba(142, 197, 255, 0.07);
  border-left: 2px solid v.$color-info;
  border-radius: 4px;

  svg {
    flex: 0 0 auto;
    margin-top: 0.05rem;
  }
}
</style>
