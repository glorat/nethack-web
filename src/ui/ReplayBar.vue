<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import type { ReplayControl, ReplayProgress } from "../protocol";
import { REPLAY_SPEEDS, type ReplayChapter } from "./replay-bar";

const props = defineProps<{
  progress: ReplayProgress;
  lastTurn: number;
  turnsPerSecond: number;
  control: (control: ReplayControl) => void;
  chapters?: ReplayChapter[];
}>();
const emit = defineEmits<{
  /** A chapter chosen, after the replay is told to go there. */
  chapter: [chapter: ReplayChapter];
  download: [];
  exit: [];
}>();

const chapters = computed(() => props.chapters ?? []);
// stepped back from the recording's end, the page isn't at it
const atEnd = computed(() => !!props.progress.ended && !props.progress.rewound);
// the last one the replay has gone past
const current = computed(() => {
  const { line, ended } = props.progress;
  return chapters.value.reduce((at, c, i) => (c.line < line || (atEnd.value && !ended?.error) ? i : at), -1);
});
const PLAY_LABELS = ["Play", "Pause", "Play Again"];
const playLabel = computed(() => (props.progress.playing ? "Pause" : atEnd.value ? "Play Again" : "Play"));
const stepBack = () => props.control({ action: "back" });
const stepOn = () => props.control({ action: "step" });
const playOrPause = () => props.control({ action: props.progress.playing ? "pause" : "play" });
const canStepBack = computed(() => !props.progress.seeking && props.progress.turn > 1);
const canStepOn = computed(() => !props.progress.seeking && !atEnd.value);

/** A key for the replay, unless what has focus uses it: the slider and speed menu their arrows, a button its Space. */
const replayKey = (e: KeyboardEvent): (() => void) | null => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return null;
  const target = e.target as HTMLElement | null;
  if (target?.closest("input, select, textarea, [contenteditable], [role='dialog'], [role='menu']")) return null;
  if (e.key === "ArrowLeft") return canStepBack.value ? stepBack : () => {};
  if (e.key === "ArrowRight") return canStepOn.value ? stepOn : () => {};
  if (e.key === " " && !e.repeat && !target?.closest("button") && !props.progress.seeking) return playOrPause;
  return null;
};
const onKey = (e: KeyboardEvent) => {
  const act = replayKey(e);
  if (!act) return;
  e.preventDefault();
  act();
};
onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));

const typingTurn = ref(false);
const turnInput = ref<HTMLInputElement | null>(null);
const turnButton = ref<HTMLButtonElement | null>(null);
const typeTurn = async () => {
  typingTurn.value = true;
  await nextTick();
  turnInput.value?.select();
};
const stopTypingTurn = async () => {
  typingTurn.value = false;
  await nextTick();
  turnButton.value?.focus();
};
const goToTypedTurn = () => {
  const typed = turnInput.value?.value ?? "";
  const turn = Math.min(Math.max(Math.round(Number(typed)), 1), props.lastTurn);
  void stopTypingTurn();
  if (typed !== "" && !Number.isNaN(turn)) props.control({ action: "seek", turn });
};

const go = (chapter: ReplayChapter) => {
  props.control({ action: "seek", line: chapter.line });
  emit("chapter", chapter);
};
</script>

<template>
  <div class="replay-bar" role="toolbar" aria-label="Replay">
    <button class="replay-step" aria-label="Step back a turn" title="Step back a turn (←)" aria-keyshortcuts="ArrowLeft" :disabled="!canStepBack" @click="stepBack">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8l5 5" /></svg>
    </button>
    <button class="replay-play" :title="`${playLabel} (Space)`" aria-keyshortcuts="Space" :disabled="progress.seeking" @click="playOrPause">
      <!-- the button is as wide as its widest label -->
      <span v-for="l in PLAY_LABELS" :key="l" :class="{ unshown: l !== playLabel }">{{ l }}</span>
    </button>
    <button class="replay-step" aria-label="Step a turn" title="Step a turn (→)" aria-keyshortcuts="ArrowRight" :disabled="!canStepOn" @click="stepOn">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3l5 5-5 5" /></svg>
    </button>
    <!-- Vue 3.5's patchProp sets each option's value attribute on every redraw, and Chrome closes an open menu when it does -->
    <!-- the bar redraws each turn, so the menu redraws only when the speed changes -->
    <select v-memo="[turnsPerSecond]" aria-label="Speed" :value="String(turnsPerSecond)" @change="control({ action: 'speed', turnsPerSecond: Number(($event.target as HTMLSelectElement).value) })">
      <option v-for="s in REPLAY_SPEEDS" :key="s.label" :value="String(s.turnsPerSecond)">{{ s.label }}</option>
    </select>
    <span class="replay-track">
      <input type="range" aria-label="Turn" min="0" :max="lastTurn" :value="progress.turn" :disabled="progress.seeking" @change="control({ action: 'seek', turn: Number(($event.target as HTMLInputElement).value) })" />
      <template v-if="lastTurn > 0">
        <!-- the chapter row below offers the same, for keyboards and screen readers -->
        <button
          v-for="(c, i) in chapters"
          :key="i"
          type="button"
          :class="`replay-mark ${c.kind}`"
          :style="{ left: `${Math.min(100, (c.turn / lastTurn) * 100)}%` }"
          :title="`Turn ${c.turn}: ${c.text}`"
          :aria-label="`Go to turn ${c.turn}: ${c.text}`"
          tabindex="-1"
          aria-hidden="true"
          :disabled="progress.seeking"
          @click="go(c)"
        />
      </template>
    </span>
    <form v-if="typingTurn" class="replay-turn" @submit.prevent="goToTypedTurn">
      Turn
      <input ref="turnInput" type="number" inputmode="numeric" aria-label="Go to turn" min="1" :max="lastTurn" :value="progress.turn" :style="{ width: `${String(lastTurn).length + 4}ch` }" @keydown.esc.stop="stopTypingTurn" @blur="typingTurn = false" />
      of {{ lastTurn }}
    </form>
    <button v-else ref="turnButton" class="replay-turn" title="Go to a turn" :disabled="progress.seeking" @click="typeTurn">{{ progress.seeking ? "Going to turn…" : `Turn ${progress.turn} of ${lastTurn}` }}</button>
    <span v-if="progress.ended?.error" class="replay-error">This replay is no longer available.</span>
    <span v-if="atEnd && !progress.ended?.error" class="replay-done">End of the recording</span>
    <span class="replay-spacer" />
    <button @click="emit('download')">Download</button>
    <button @click="emit('exit')">Exit Replay</button>
    <div v-if="chapters.length" class="replay-chapters" role="group" aria-label="Chapters">
      <button v-for="(c, i) in chapters" :key="i" type="button" :class="`replay-chapter ${c.kind}`" :aria-current="i === current ? 'step' : undefined" :disabled="progress.seeking" @click="go(c)"><small>T{{ c.turn }}</small> {{ c.text }}</button>
    </div>
  </div>
</template>

<style scoped>
.replay-step { display: inline-grid; place-items: center; }
.replay-play { display: inline-grid; }
.replay-play > span { grid-area: 1 / 1; }
.replay-play > .unshown { visibility: hidden; }
.replay-track { position: relative; display: flex; flex: 1 1 160px; min-width: 120px; }
.replay-track input[type="range"] { flex: 1; min-width: 0; }
.replay-mark:disabled { cursor: default; opacity: 0.6; }
.replay-chapters { display: flex; gap: 6px; overflow-x: auto; flex: 1 0 100%; padding: 2px 0; }
.replay-chapter { flex: none; padding: 2px 10px; border-radius: 999px; font-size: 12px; }
.replay-chapter small { color: var(--muted); font-variant-numeric: tabular-nums; }
.replay-turn { font-variant-numeric: tabular-nums; white-space: nowrap; }
button.replay-turn { padding: 2px 4px; border: 0; background: none; color: inherit; font: inherit; cursor: text; }
button.replay-turn:disabled { opacity: 1; }
button.replay-turn:hover:not(:disabled) { text-decoration: underline dotted; }
.replay-turn input { font: inherit; }
</style>
