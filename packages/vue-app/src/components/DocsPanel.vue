<script setup lang="ts">
import { ref } from 'vue';
import {
  BookOpen,
  Check,
  Circle,
  Code2,
  Copy,
  Crown,
  Grid3X3,
  MousePointerClick,
  MoveUpRight,
  Sparkles,
  Trophy,
} from '@lucide/vue';
import { LIT_ATTRIBUTES, LIT_EVENTS, LIT_SNIPPETS, RULE_SECTIONS } from '@checkers/core';
import type { RuleSection } from '@checkers/core';
import { useGameStore } from '../stores/game';

const store = useGameStore();
const copied = ref<string | null>(null);

const ruleIcons = {
  board: Grid3X3,
  piece: Circle,
  jump: MoveUpRight,
  crown: Crown,
  trophy: Trophy,
  mouse: MousePointerClick,
} satisfies Record<RuleSection['icon'], unknown>;

async function copySnippet(key: string, text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    copied.value = key;
    window.setTimeout(() => {
      if (copied.value === key) copied.value = null;
    }, 1600);
  } catch {
    // Clipboard API may be blocked; the code remains selectable.
  }
}
</script>

<template>
  <div class="docs">
    <section class="docs-section">
      <div class="section-heading">
        <span class="heading-icon"><BookOpen :size="17" /></span>
        <div>
          <h3>Rules of the game</h3>
          <p>Simple, step-by-step — as if you were learning for the very first time</p>
        </div>
      </div>

      <div class="live-board-card">
        <div class="live-board-head">
          <strong><Sparkles :size="14" /> Your board right now</strong>
          <span>Dark squares only · Obsidian moves first</span>
        </div>
        <div class="mini-board" role="img" aria-label="Miniature view of the current board">
          <div
            v-for="(piece, index) in store.state.board.flat()"
            :key="index"
            class="mini-cell"
            :class="{
              dark: (Math.floor(index / 8) + (index % 8)) % 2 === 1,
              'last-from': store.lastMove && store.lastMove.from.row === Math.floor(index / 8) && store.lastMove.from.col === index % 8,
              'last-to': store.lastMove && store.lastMove.to.row === Math.floor(index / 8) && store.lastMove.to.col === index % 8,
            }"
          >
            <span v-if="piece" class="mini-stone" :class="[piece.player, piece.type]">
              <Crown v-if="piece.type === 'king'" :size="9" :stroke-width="2.6" />
            </span>
          </div>
        </div>
        <p class="legend">
          <span><i class="dot obsidian"></i> Obsidian (dark)</span>
          <span><i class="dot ivory"></i> Ivory (light)</span>
          <span><Crown :size="12" /> King</span>
        </p>
      </div>

      <article v-for="rule in RULE_SECTIONS" :key="rule.id" class="rule-card">
        <div class="rule-head">
          <span class="rule-icon">
            <component :is="ruleIcons[rule.icon]" :size="17" />
          </span>
          <div>
            <h4>{{ rule.title }}</h4>
            <span class="rule-subtitle">{{ rule.subtitle }}</span>
          </div>
        </div>
        <p v-for="(paragraph, index) in rule.paragraphs" :key="index">{{ paragraph }}</p>
        <ul v-if="rule.bullets">
          <li v-for="(bullet, index) in rule.bullets" :key="index">{{ bullet }}</li>
        </ul>
        <p v-if="rule.tip" class="rule-tip"><Sparkles :size="13" /> {{ rule.tip }}</p>
      </article>
    </section>

    <section class="docs-section integration">
      <div class="section-heading">
        <span class="heading-icon"><Code2 :size="17" /></span>
        <div>
          <h3>Using the &lt;checkers-3d&gt; Lit web component</h3>
          <p>Drop the reusable custom element into any web application</p>
        </div>
      </div>

      <p class="intro">
        <code>&lt;checkers-3d&gt;</code> is a standalone <strong>Lit + Three.js</strong> custom
        element that shares the same rules engine, renderer and AI service as this app. It fills
        its parent container, renders all UI in its Shadow DOM with custom SCSS, and communicates
        through standard attributes/properties and <code>CustomEvent</code>s. In
        <strong>Human vs. Human</strong> mode it needs no network or API key at all.
      </p>

      <h4 class="sub-heading">1. Install</h4>
      <div class="code-block">
        <button type="button" aria-label="Copy install command" @click="copySnippet('install', LIT_SNIPPETS.install)">
          <Check v-if="copied === 'install'" :size="14" />
          <Copy v-else :size="14" />
        </button>
        <pre><code>{{ LIT_SNIPPETS.install }}</code></pre>
      </div>

      <h4 class="sub-heading">2. Attributes &amp; reactive properties</h4>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Attribute / property</th><th>Type</th><th>Default</th><th>What it does</th></tr>
          </thead>
          <tbody>
            <tr v-for="row in LIT_ATTRIBUTES" :key="row.name">
              <td><code>{{ row.name }}</code></td>
              <td><code>{{ row.type }}</code></td>
              <td><code>{{ row.defaultValue }}</code></td>
              <td>{{ row.description }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h4 class="sub-heading">3. Custom events</h4>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Event</th><th>detail</th><th>Fired when</th></tr>
          </thead>
          <tbody>
            <tr v-for="event in LIT_EVENTS" :key="event.name">
              <td><code>{{ event.name }}</code></td>
              <td><code>{{ event.detail }}</code></td>
              <td>{{ event.description }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h4 class="sub-heading">4. Complete HTML example</h4>
      <div class="code-block">
        <button type="button" aria-label="Copy HTML example" @click="copySnippet('html', LIT_SNIPPETS.html)">
          <Check v-if="copied === 'html'" :size="14" />
          <Copy v-else :size="14" />
        </button>
        <pre><code>{{ LIT_SNIPPETS.html }}</code></pre>
      </div>

      <h4 class="sub-heading">5. Importing in a bundler (Vue, React, Angular, Vite)</h4>
      <div class="code-block">
        <button type="button" aria-label="Copy bundler example" @click="copySnippet('library', LIT_SNIPPETS.library)">
          <Check v-if="copied === 'library'" :size="14" />
          <Copy v-else :size="14" />
        </button>
        <pre><code>{{ LIT_SNIPPETS.library }}</code></pre>
      </div>

      <p class="note">
        <strong>Storage-agnostic:</strong> the component never saves state or settings. Pass
        <code>game-state</code> and <code>user-settings</code> as inputs and listen to
        <code>state-change</code>, <code>settings-change</code>, <code>game-reset</code> and
        <code>game-over</code> to persist them yourself. Keys are sent directly from the browser
        to Gemini, OpenAI or Claude and are never bundled into the component.
      </p>
    </section>
  </div>
</template>

<style scoped lang="scss">
@use '../styles/variables' as v;

.docs {
  display: flex;
  flex-direction: column;
  gap: 1.35rem;
}

.docs-section {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.section-heading {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding-bottom: 0.55rem;
  border-bottom: 1px solid v.$color-border;

  .heading-icon {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    color: #17140c;
    background: v.$color-accent;
    border-radius: 8px;
  }

  h3 {
    margin: 0;
    font-size: 0.96rem;
    color: v.$color-text;
  }

  p {
    margin: 0.1rem 0 0;
    font-size: 0.72rem;
    color: v.$color-muted;
  }
}

.live-board-card {
  padding: 0.8rem;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid v.$color-border;
  border-radius: v.$radius-sm;

  .live-board-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.6rem;
    font-size: 0.76rem;

    strong {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      color: v.$color-accent;
    }

    span {
      font-size: 0.68rem;
      color: v.$color-muted;
    }
  }
}

.mini-board {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 1px;
  width: min(224px, 100%);
  margin: 0 auto;
  padding: 3px;
  background: #2b190f;
  border: 2px solid #5b3a22;
  border-radius: 5px;
  aspect-ratio: 1;
}

.mini-cell {
  display: grid;
  place-items: center;
  background: #d9b584;

  &.dark {
    background: #4a2d1c;
  }

  &.last-from {
    box-shadow: inset 0 0 0 2px rgba(142, 197, 255, 0.75);
  }

  &.last-to {
    box-shadow: inset 0 0 0 2px rgba(110, 242, 194, 0.9);
  }
}

.mini-stone {
  display: grid;
  place-items: center;
  width: 78%;
  height: 78%;
  border-radius: 50%;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);

  &.black {
    color: v.$color-accent;
    background: #16181f;
    border: 1px solid #9e2334;
  }

  &.white {
    color: v.$color-accent-dark;
    background: #f3ece0;
    border: 1px solid #9e2334;
  }
}

.legend {
  display: flex;
  justify-content: center;
  gap: 0.9rem;
  margin: 0.6rem 0 0;
  font-size: 0.68rem;
  color: v.$color-muted;

  span {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }

  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;

    &.obsidian {
      background: #16181f;
      border: 1px solid #9e2334;
    }

    &.ivory {
      background: #f3ece0;
    }
  }
}

.rule-card {
  padding: 0.85rem 0.9rem;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid v.$color-border;
  border-radius: v.$radius-sm;

  .rule-head {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin-bottom: 0.6rem;
  }

  .rule-icon {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    flex: 0 0 auto;
    color: v.$color-accent;
    background: rgba(227, 184, 92, 0.12);
    border-radius: 8px;
  }

  h4 {
    margin: 0;
    font-size: 0.86rem;
    color: v.$color-text;
  }

  .rule-subtitle {
    font-size: 0.72rem;
    color: v.$color-muted;
  }

  p {
    margin: 0 0 0.5rem;
    font-size: 0.8rem;
    line-height: 1.6;
    color: v.$color-muted;

    &:last-child {
      margin-bottom: 0;
    }
  }

  ul {
    margin: 0 0 0.55rem;
    padding-left: 1.2rem;
    font-size: 0.78rem;
    line-height: 1.6;
    color: v.$color-muted;
  }

  .rule-tip {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    margin: 0;
    padding: 0.5rem 0.65rem;
    color: v.$color-accent;
    background: rgba(227, 184, 92, 0.09);
    border-left: 2px solid v.$color-accent;
    border-radius: 4px;
    font-size: 0.75rem;

    svg {
      flex: 0 0 auto;
      margin-top: 0.12rem;
    }
  }
}

.intro,
.note {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.6;
  color: v.$color-muted;

  code {
    padding: 0.05rem 0.3rem;
    color: v.$color-accent;
    background: rgba(227, 184, 92, 0.1);
    border-radius: 4px;
  }
}

.note {
  padding: 0.65rem 0.8rem;
  color: v.$color-info;
  background: rgba(142, 197, 255, 0.07);
  border-left: 2px solid v.$color-info;
  border-radius: 4px;
}

.sub-heading {
  margin: 0.35rem 0 0;
  font-size: 0.82rem;
  color: v.$color-text;
}

.code-block {
  position: relative;
  padding: 0.75rem;
  background: rgba(0, 0, 0, 0.4);
  border: 1px solid v.$color-border;
  border-radius: v.$radius-sm;

  button {
    position: absolute;
    top: 0.45rem;
    right: 0.45rem;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    color: v.$color-muted;
    background: rgba(255, 255, 255, 0.07);
    border: 1px solid v.$color-border;
    border-radius: 5px;
    cursor: pointer;

    &:hover {
      color: v.$color-accent;
    }
  }

  pre {
    margin: 0;
    padding-right: 1.75rem;
    overflow-x: auto;
    font-family: v.$font-mono;
    font-size: 0.71rem;
    line-height: 1.55;
    color: #d7e3f4;
    white-space: pre;
  }
}

.table-wrap {
  overflow-x: auto;
  border: 1px solid v.$color-border;
  border-radius: v.$radius-sm;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.74rem;

  th,
  td {
    padding: 0.45rem 0.55rem;
    text-align: left;
    vertical-align: top;
    border-bottom: 1px solid v.$color-border;
  }

  th {
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: v.$color-accent;
    background: rgba(255, 255, 255, 0.03);
  }

  td {
    color: v.$color-muted;
  }

  tr:last-child td {
    border-bottom: 0;
  }

  code {
    font-family: v.$font-mono;
    font-size: 0.71rem;
    color: v.$color-text;
    white-space: nowrap;
  }
}
</style>
