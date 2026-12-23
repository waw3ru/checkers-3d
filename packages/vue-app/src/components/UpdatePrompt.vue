<script setup lang="ts">
import { RefreshCw, Sparkles, X } from '@lucide/vue';
import { useGameStore } from '../stores/game';

const store = useGameStore();

async function updateNow(): Promise<void> {
  await store.applySWUpdate();
}
</script>

<template>
  <Transition name="update">
    <div
      v-if="store.swUpdatePopupOpen && store.swUpdateAvailable"
      class="overlay"
      @click.self="store.dismissSWUpdatePopup()"
    >
      <section
        class="update-card"
        role="dialog"
        aria-modal="true"
        aria-label="New version available"
      >
        <button
          type="button"
          class="close-btn"
          aria-label="Dismiss update prompt"
          @click="store.dismissSWUpdatePopup()"
        >
          <X :size="18" />
        </button>

        <div class="update-icon"><RefreshCw :size="24" /></div>
        <h2>New version available</h2>
        <p>
          A fresh build of 3D Checkers is ready with the latest features and offline improvements.
          Update now to load it — your saved game and settings will stay intact.
        </p>
        <div class="note"><Sparkles :size="14" /> Offline play resumes once the update finishes.</div>

        <div class="actions">
          <button type="button" class="primary" @click="updateNow">
            <RefreshCw :size="15" />
            Update now
          </button>
          <button type="button" @click="store.dismissSWUpdatePopup()">Later</button>
        </div>
      </section>
    </div>
  </Transition>
</template>

<style scoped lang="scss">
@use '../styles/variables' as v;
@use '../styles/mixins' as m;

.overlay {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(4, 7, 12, 0.7);
  backdrop-filter: blur(8px);
}

.update-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 400px;
  max-width: 94vw;
  padding: 1.7rem 1.5rem 1.4rem;
  text-align: center;
  @include m.panel;
  border-radius: v.$radius-lg;

  .close-btn {
    position: absolute;
    top: 0.7rem;
    right: 0.7rem;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    color: v.$color-muted;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid v.$color-border;
    border-radius: 8px;
    cursor: pointer;

    &:hover {
      color: v.$color-accent;
      border-color: v.$color-border-strong;
    }
  }

  .update-icon {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    margin-bottom: 0.9rem;
    color: #17140c;
    background: linear-gradient(135deg, #f3cf80, v.$color-accent);
    border-radius: 14px;
    box-shadow: 0 10px 26px rgba(227, 184, 92, 0.22);
  }

  h2 {
    margin: 0 0 0.45rem;
    font-size: 1.1rem;
    color: v.$color-text;
  }

  p {
    margin: 0 0 0.9rem;
    font-size: 0.82rem;
    line-height: 1.55;
    color: v.$color-muted;
  }

  .note {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    width: 100%;
    margin-bottom: 1.25rem;
    padding: 0.6rem 0.75rem;
    text-align: left;
    font-size: 0.74rem;
    color: v.$color-info;
    background: rgba(142, 197, 255, 0.07);
    border-left: 2px solid v.$color-info;
    border-radius: 4px;
  }

  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.55rem;
    width: 100%;

    .primary {
      @include m.button-primary;
    }

    button:not(.primary) {
      @include m.button;
    }
  }
}

.update-enter-active,
.update-leave-active {
  transition: opacity 0.2s ease;

  .update-card {
    transition: transform 0.2s ease;
  }
}

.update-enter-from,
.update-leave-to {
  opacity: 0;

  .update-card {
    transform: translateY(12px) scale(0.97);
  }
}
</style>
