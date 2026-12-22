<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  BookOpen,
  Code2,
  Dices,
  Gamepad2,
  History,
  Mail,
  Maximize2,
  Minimize2,
  Settings,
  UserRound,
  X,
} from '@lucide/vue';
import ControlPanel from './ControlPanel.vue';
import DocsPanel from './DocsPanel.vue';
import MoveHistory from './MoveHistory.vue';
import SettingsPanel from './SettingsPanel.vue';

type TabId = 'controls' | 'history' | 'settings' | 'docs';

const props = defineProps<{
  open: boolean;
  initialTab?: TabId;
}>();
const emit = defineEmits<{ close: [] }>();

const activeTab = ref<TabId>(props.initialTab ?? 'controls');
const expanded = ref(false);

const tabs: Array<{ id: TabId; label: string }> = [
  { id: 'controls', label: 'Controls' },
  { id: 'history', label: 'Move history' },
  { id: 'settings', label: 'Settings' },
  { id: 'docs', label: 'Docs' },
];

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      activeTab.value = props.initialTab ?? 'controls';
      // Content-heavy tabs open enlarged automatically.
      expanded.value = activeTab.value === 'docs';
    }
  },
);

watch(activeTab, (tab) => {
  if (tab === 'docs') expanded.value = true;
  else expanded.value = false;
});

function onKeydown(event: KeyboardEvent): void {
  if (props.open && event.key === 'Escape') emit('close');
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <Transition name="panel">
    <div v-if="open" class="overlay" @click.self="emit('close')">
      <section
        class="game-panel"
        :class="[`tab-${activeTab}`, { expanded }]"
        role="dialog"
        aria-modal="true"
        aria-label="Game panel"
      >
        <header class="panel-header">
          <div class="panel-title">
            <span class="title-icon"><Gamepad2 :size="18" /></span>
            <div>
              <h2>Game panel</h2>
              <p>Controls, history, settings &amp; docs</p>
            </div>
          </div>
          <div class="header-actions">
            <button
              type="button"
              class="icon-btn"
              :aria-label="expanded ? 'Shrink panel' : 'Enlarge panel'"
              :title="expanded ? 'Shrink panel' : 'Enlarge panel'"
              @click="expanded = !expanded"
            >
              <Minimize2 v-if="expanded" :size="17" />
              <Maximize2 v-else :size="17" />
            </button>
            <button type="button" class="icon-btn close-btn" aria-label="Close panel" @click="emit('close')">
              <X :size="19" />
            </button>
          </div>
        </header>

        <nav class="tabs" role="tablist" aria-label="Game panel sections">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.id"
            :class="{ active: activeTab === tab.id }"
            @click="activeTab = tab.id"
          >
            <Gamepad2 v-if="tab.id === 'controls'" :size="15" />
            <History v-else-if="tab.id === 'history'" :size="15" />
            <Settings v-else-if="tab.id === 'settings'" :size="15" />
            <BookOpen v-else :size="15" />
            {{ tab.label }}
          </button>
        </nav>

        <div class="panel-body">
          <ControlPanel
            v-if="activeTab === 'controls'"
            @open-settings="activeTab = 'settings'"
          />
          <MoveHistory v-else-if="activeTab === 'history'" />
          <SettingsPanel v-else-if="activeTab === 'settings'" />
          <DocsPanel v-else />
        </div>

        <footer class="contrast-footer">
          <div class="footer-item">
            <Dices :size="16" />
            <div>
              <span class="footer-kicker">The game</span>
              <strong>3D Checkers (Draughts) · Standard 8×8</strong>
            </div>
          </div>
          <div class="footer-item">
            <Code2 :size="16" />
            <div>
              <span class="footer-kicker">Built with</span>
              <strong>Three.js · Vue 3 · Pinia · TypeScript</strong>
            </div>
          </div>
          <div class="footer-item">
            <UserRound :size="16" />
            <div>
              <span class="footer-kicker">Made by</span>
              <strong>John Waweru · waw3ru</strong>
              <a href="mailto:waweruj00@gmail.com">
                <Mail :size="12" /> waweruj00@gmail.com
              </a>
            </div>
          </div>
        </footer>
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
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(4, 7, 12, 0.62);
  backdrop-filter: blur(7px);
}

.game-panel {
  display: flex;
  flex-direction: column;
  width: 540px;
  height: 600px;
  max-width: 96vw;
  max-height: 92dvh;
  overflow: hidden;
  @include m.panel;
  border-radius: v.$radius-lg;
  transition:
    width 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    height 0.36s cubic-bezier(0.22, 1, 0.36, 1);

  // Docs has much more content, so the popup grows smoothly when that tab opens.
  &.tab-docs {
    width: 860px;
    height: 760px;
  }

  // Manual enlarge toggle from the header works on every tab.
  &.expanded {
    width: 1040px;
    height: 880px;
  }

  @media (max-width: 900px) {
    width: 96vw;
    height: 92dvh;

    &.tab-docs,
    &.expanded {
      width: 96vw;
      height: 92dvh;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.95rem 1.15rem;
  border-bottom: 1px solid v.$color-border;

  .panel-title {
    display: flex;
    align-items: center;
    gap: 0.65rem;

    h2 {
      margin: 0;
      font-size: 0.98rem;
      color: v.$color-text;
    }

    p {
      margin: 0.1rem 0 0;
      font-size: 0.72rem;
      color: v.$color-muted;
    }
  }

  .title-icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    color: #17140c;
    background: v.$color-accent;
    border-radius: 9px;
  }

  .header-actions {
    display: flex;
    gap: 0.4rem;
  }

  .icon-btn {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    color: v.$color-muted;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid v.$color-border;
    border-radius: 8px;
    cursor: pointer;
    transition: color 0.18s ease, background 0.18s ease, border-color 0.18s ease;

    &:hover {
      color: v.$color-accent;
      background: rgba(255, 255, 255, 0.12);
      border-color: v.$color-border-strong;
    }
  }
}

.tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.3rem;
  padding: 0.55rem 0.9rem 0;
  border-bottom: 1px solid v.$color-border;

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    padding: 0.6rem 0.4rem;
    color: v.$color-muted;
    background: none;
    border: 0;
    border-bottom: 2px solid transparent;
    font-family: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
    transition: color 0.18s ease, border-color 0.18s ease;

    &:hover {
      color: v.$color-text;
    }

    &.active {
      color: v.$color-accent;
      border-bottom-color: v.$color-accent;
    }
  }
}

.panel-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 1.1rem 1.15rem;
  overflow-y: auto;
}

// Deliberately contrasting light parchment/gold band against the dark glass UI.
.contrast-footer {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.65rem;
  padding: 0.9rem 1.15rem 1rem;
  color: #1b1d24;
  background: linear-gradient(115deg, #f6ecd2 0%, #e8c982 55%, #e3b85c 100%);
  border-top: 3px solid #fff4d6;
  font-family: Georgia, 'Times New Roman', serif;

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
    gap: 0.5rem;
  }

  .footer-item {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;

    svg {
      flex: 0 0 auto;
      margin-top: 0.1rem;
      color: #6b4710;
    }

    .footer-kicker {
      display: block;
      font-family: v.$font-sans;
      font-size: 0.6rem;
      font-weight: 750;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: #6b4710;
    }

    strong {
      display: block;
      font-size: 0.76rem;
      line-height: 1.35;
      color: #14161d;
    }

    a {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      margin-top: 0.15rem;
      font-family: v.$font-sans;
      font-size: 0.7rem;
      color: #4d3209;
      text-decoration: underline;
    }
  }
}

.panel-enter-active,
.panel-leave-active {
  transition: opacity 0.2s ease;

  .game-panel {
    transition: transform 0.2s ease;
  }
}

.panel-enter-from,
.panel-leave-to {
  opacity: 0;

  .game-panel {
    transform: translateY(12px) scale(0.98);
  }
}
</style>
