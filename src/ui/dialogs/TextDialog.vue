<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import { keyCode, type KeyLike } from "../../port/keys";
import { keyLike } from "../keyevent";

defineProps<{ lines: { attr: number; text: string }[] }>();
/** next: a key that closed the window, for the game to have next. */
const emit = defineEmits<{ done: [next?: KeyLike] }>();

// Return, ^J, ^C, space and Esc
const DISMISS = [13, 10, 3, 32, 27];
const ATR_BOLD = 1;
const ATR_INVERSE = 7;

const onKey = (e: KeyboardEvent) => {
  const k = keyLike(e);
  const code = keyCode(k);
  if (code === null) return;
  e.preventDefault();
  e.stopPropagation();
  // a dismiss key passed on would answer the game's next prompt; any other is the player playing on
  if (DISMISS.includes(code)) return emit("done");
  // but not a key typed before the window opened, replayed into it: the window waits to be seen
  if (!e.isTrusted) return;
  emit("done", k);
};
// before the dialog is painted, or a fast key press is lost
onMounted(() => window.addEventListener("keydown", onKey, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey, true));
</script>

<template>
  <div class="dialog-backdrop">
    <div class="dialog text-dialog" role="dialog">
      <pre class="text-body"><div v-for="(l, i) in lines" :key="i" :class="l.attr === ATR_BOLD || l.attr === ATR_INVERSE ? 'strong' : undefined">{{ l.text || " " }}</div></pre>
      <div class="dialog-buttons">
        <button class="primary" @click="emit('done')">OK</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.text-body {
  font: calc(12px * var(--text-scale))/1.35 var(--mono);
  overflow: auto;
  margin: 0;
  user-select: text;
}
</style>
