<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { History } from '@lucide/vue';
import { useGameStore } from '../stores/game';

const store = useGameStore();
const list = ref<HTMLUListElement | null>(null);

watch(
  () => store.moveLog.length,
  async () => {
    await nextTick();
    if (list.value) list.value.scrollTop = list.value.scrollHeight;
  },
);
</script>

<template>
  <section class="history-tab">
    <div class="head">
      <h2><History :size="15" /> Move history</h2>
      <span class="count">{{ store.state.plies }} plies</span>
    </div>

    <ul ref="list" class="moves">
      <li v-if="store.moveLog.length === 0" class="empty">No moves yet. Obsidian plays first.</li>
      <li v-for="(entry, index) in store.moveLog" :key="index" :class="entry.player">
        <span class="num">{{ entry.number }}{{ entry.player === 'black' ? '.' : '…' }}</span>
        <span class="notation">{{ entry.notation }}</span>
        <span v-if="entry.isCapture" class="tag capture">capture</span>
        <span v-if="entry.promotes" class="tag king">king</span>
      </li>
    </ul>

    <div class="captures">
      <div>
        <span class="stone obsidian"></span>
        <span>Obsidian captured</span>
        <strong>{{ store.state.captured.black }}</strong>
      </div>
      <div>
        <span class="stone ivory"></span>
        <span>Ivory captured</span>
        <strong>{{ store.state.captured.white }}</strong>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
@use '../styles/variables' as v;

.history-tab {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.75rem;

  h2 {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    font-size: 0.85rem;
    font-weight: 700;
    color: v.$color-text;
  }

  .count {
    font-size: 0.74rem;
    color: v.$color-muted;
  }
}

.moves {
  flex: 1 1 auto;
  min-height: 160px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  font-size: 0.8rem;

  li {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.34rem 0.4rem;
    border-radius: 5px;
    font-family: v.$font-mono;

    &:nth-child(odd) {
      background: rgba(255, 255, 255, 0.025);
    }

    &.empty {
      padding: 0.8rem 0.2rem;
      font-family: v.$font-sans;
      color: v.$color-muted;
    }
  }

  .num {
    min-width: 2.1rem;
    color: v.$color-muted;
  }

  .notation {
    flex: 1;
    color: v.$color-text;
  }

  .tag {
    padding: 0.1rem 0.35rem;
    font-family: v.$font-sans;
    font-size: 0.62rem;
    border-radius: 4px;

    &.capture {
      color: v.$color-danger;
      background: rgba(255, 138, 122, 0.12);
    }

    &.king {
      color: v.$color-accent;
      background: rgba(227, 184, 92, 0.14);
    }
  }
}

.captures {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 1px solid v.$color-border;
  font-size: 0.76rem;
  color: v.$color-muted;

  div {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  strong {
    margin-left: auto;
    color: v.$color-text;
  }
}

.stone {
  width: 11px;
  height: 11px;
  border-radius: 50%;

  &.obsidian {
    background: #20242e;
    border: 1px solid rgba(255, 255, 255, 0.25);
  }

  &.ivory {
    background: #f3ece0;
  }
}
</style>
