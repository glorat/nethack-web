<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from "vue";
import type { FinishedScore } from "../mode";
import ScoreWait from "./ScoreWait.vue";

export interface Scoring {
  startedAt: number;
  expectedMs: number;
  /** The points the game itself counted, shown until the score comes. */
  preview?: number;
  /** Null until it comes. */
  score: FinishedScore | null;
}

const props = defineProps<{
  /** What the core said as it ended, such as a farewell. */
  text: string;
  onNewGame: () => void;
  onQuit: () => void;
  /** Watches the game again; absent until its recording has come, or if it can't replay. */
  onReplay?: () => void;
  /** The game's score, for a game that gets one. */
  scoring?: Scoring;
}>();

const pointsText = (points: number) => `You scored ${points.toLocaleString()} ${points === 1 ? "point" : "points"}. `;
const score = computed(() => props.scoring?.score);
const signInAt = (address: string) => location.assign(address);
const signIn = computed(() => (score.value?.kind === "scored" ? score.value.signIn : undefined));
const onKey = (e: KeyboardEvent) => {
  // not a key held from closing the last window, which the player pressed before this appeared
  const key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (!["enter", "escape", "q", "r", "n"].includes(key)) return;
  if (key === "r" && !props.onReplay) return;
  // Enter on a link or button is for that, such as the game's page, and for nothing behind the dialog
  if (key === "enter" && e.target instanceof Element && e.target.closest("a, button")) {
    e.stopImmediatePropagation();
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  if (key === "enter" || key === "n") props.onNewGame();
  else if (key === "r") props.onReplay?.();
  else props.onQuit();
};
onMounted(() => window.addEventListener("keydown", onKey, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey, true));
</script>

<template>
  <div class="dialog-backdrop">
    <div class="dialog" role="dialog" aria-label="The game is over">
      <div class="dialog-title">The game is over</div>
      <div>{{ text ? `${text} ` : "" }}Start a new game, or quit to the home page.</div>
      <!-- there from the start, so what replaces the wait is announced -->
      <div role="status">
        <template v-if="scoring">
          <template v-if="!score">
            <div v-if="scoring.preview !== undefined" class="score-line">{{ pointsText(scoring.preview) }}</div>
            <ScoreWait :started-at="scoring.startedAt" :expected-ms="scoring.expectedMs" :label="scoring.preview === undefined ? 'Working out your score…' : 'Confirming your score…'" />
          </template>
          <div v-else-if="score.kind === 'unscored'" class="score-line">This game couldn't be scored.</div>
          <div v-else-if="score.kind === 'later'" class="score-line">
            {{ scoring.preview === undefined ? "" : pointsText(scoring.preview) }}Your score isn't confirmed yet. It will appear on the home page.
          </div>
          <template v-else>
            <div class="score-line">{{ score.points === undefined ? "Your game is scored. " : pointsText(score.points) }}<a :href="score.address">See your game's page</a></div>
            <div v-if="score.signIn" class="score-sign-in">It's public as Anonymous. Sign in to put your handle on it.</div>
          </template>
        </template>
      </div>
      <div class="dialog-buttons">
        <button v-if="signIn" class="dialog-left" @click="signInAt(signIn)">Sign In…</button>
        <button v-if="onReplay" aria-keyshortcuts="r" @click="onReplay"><span class="answer-key">r</span> Replay</button>
        <button aria-keyshortcuts="q" @click="onQuit"><span class="answer-key">q</span> Quit</button>
        <button class="primary" aria-keyshortcuts="n" @click="onNewGame"><span class="answer-key">n</span> New Game</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.score-sign-in {
  margin-top: 6px;
  color: var(--muted);
}
</style>
