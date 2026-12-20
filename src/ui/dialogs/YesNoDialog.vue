<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { keyCode } from "../../port/keys";
import { keyLike } from "../keyevent";
import { answerLabel, answersInRow, countKey, visibleAnswers } from "../../port/yn";

const props = defineProps<{ query: string; choices: string; defaultChoice: string }>();
/** count: with '#', how many a counted answer takes. */
const emit = defineEmits<{ done: [key: string | null, count?: number] }>();

const keys = computed(() => visibleAnswers(props.choices));
const labels = computed(() => keys.value.map((k) => answerLabel(props.choices, k)));
const inRow = computed(() => answersInRow(labels.value));
// with '#' in the choices, digits typed first take only that many
const allowsCount = computed(() => props.choices.includes("#"));
const count = ref<number | null>(null);
const done = (key: string | null, n?: number) => (n === undefined ? emit("done", key) : emit("done", key, n));
// Yes while counting takes the count, as the y key does
const answer = (k: string) => {
  const step = k === "y" && count.value !== null ? countKey(count.value, "y") : null;
  if (step && "answer" in step) return done(step.answer, step.count);
  done(k);
};
const onKey = (e: KeyboardEvent) => {
  if (e.key === "Shift" || e.key === "Control" || e.key === "Alt" || e.key === "Meta") return;
  e.preventDefault();
  e.stopPropagation();
  const step = allowsCount.value ? countKey(count.value, e.key) : null;
  if (step && "answer" in step) return done(step.answer, step.count);
  if (step) return void (count.value = step.count);
  if (e.key === "Escape") return done(null);
  if (e.key === "Enter" || e.key === " ") return done(props.defaultChoice || null);
  // with no choices any key answers, as for "Open where? [.>]", so arrows map to hjkl as in play
  if (!keys.value.length) {
    const code = keyCode(keyLike(e));
    if (code !== null && code < 128) done(String.fromCharCode(code));
    return;
  }
  if (e.key.length === 1 && props.choices.includes(e.key)) done(e.key);
};
// before the dialog is painted, or a fast key press is lost
onMounted(() => window.addEventListener("keydown", onKey, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey, true));
const buttonClass = (k: string) => [inRow.value ? "" : "answer", k === props.defaultChoice ? "primary" : ""].join(" ").trim();
// the first answer rightmost, as Cocoa lays them out
const rowOrder = computed(() => keys.value.map((k, n) => ({ k, n })).reverse());
</script>

<template>
  <div class="dialog-backdrop">
    <div class="dialog yn-dialog" role="dialog">
      <div class="dialog-title">{{ query }}</div>
      <div v-if="allowsCount" class="hint">{{ count !== null ? `Count: ${count}. Press Return to take that many.` : "Type a number first to take only that many." }}</div>
      <!-- every button shows its key, so players learn to answer from the keyboard -->
      <div v-if="inRow || !keys.length" class="dialog-buttons">
        <button v-for="{ k, n } in rowOrder" :key="k" :class="buttonClass(k)" @click="answer(k)"><span class="answer-key">{{ k }}</span><span v-if="labels[n] !== k">{{ ` ${labels[n]}` }}</span></button>
        <span v-if="!keys.length" class="hint">Press a key</span>
        <button v-if="!keys.length" @click="done(null)">Cancel</button>
      </div>
      <div v-else class="answers">
        <button v-for="(k, n) in keys" :key="k" :class="buttonClass(k)" @click="answer(k)"><span class="answer-key">{{ k }}</span><span v-if="labels[n] !== k">{{ ` ${labels[n]}` }}</span></button>
      </div>
    </div>
  </div>
</template>
