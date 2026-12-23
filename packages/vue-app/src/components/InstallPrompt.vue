<script setup lang="ts">
import { Download, Smartphone, Sparkles, X } from '@lucide/vue';
import { useGameStore } from '../stores/game';

const store = useGameStore();
</script>

<template>
  <Transition name="install">
    <div
      v-if="store.installPopupOpen && store.canInstall"
      class="overlay"
      @click.self="store.dismissInstallPrompt()"
    >
      <section
        class="install-card"
        role="dialog"
        aria-modal="true"
        aria-label="Install 3D Checkers"
      >
        <button
          type="button"
          class="close-btn"
          aria-label="Dismiss install prompt"
          @click="store.dismissInstallPrompt()"
        >
          <X :size="18" />
        </button>

        <div class="install-icon"><Download :size="24" /></div>
        <h2>Install 3D Checkers</h2>
        <p>Add the game to your home screen or desktop for full-screen play — even offline.</p>
        <ul>
          <li><Smartphone :size="14" /> Launches full-screen, no browser bar</li>
          <li><Sparkles :size="14" /> Human vs. Human works without internet</li>
        </ul>

        <div class="actions">
          <button type="button" class="primary" @click="store.installGame()">
            <Download :size="15" />
            Install game
          </button>
          <button type="button" @click="store.dismissInstallPrompt()">Not now</button>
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

.install-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 390px;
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

  .install-icon {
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
    margin: 0 0 1rem;
    font-size: 0.82rem;
    line-height: 1.55;
    color: v.$color-muted;
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    width: 100%;
    margin: 0 0 1.25rem;
    padding: 0.8rem 0.9rem;
    list-style: none;
    text-align: left;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid v.$color-border;
    border-radius: v.$radius-sm;

    li {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.76rem;
      color: v.$color-muted;

      svg {
        flex: 0 0 auto;
        color: v.$color-accent;
      }
    }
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

.install-enter-active,
.install-leave-active {
  transition: opacity 0.2s ease;

  .install-card {
    transition: transform 0.2s ease;
  }
}

.install-enter-from,
.install-leave-to {
  opacity: 0;

  .install-card {
    transform: translateY(12px) scale(0.97);
  }
}
</style>
