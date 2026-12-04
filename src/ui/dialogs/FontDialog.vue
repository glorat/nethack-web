<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { AsciiFont } from "../ascii";
import { installedFonts } from "../fonts";
import { DEFAULT_FONT_SIZE, FONT_SIZES } from "./font-sizes";

const props = defineProps<{ font: AsciiFont | null }>();
/** null for the default font; undefined to keep the font as it was. */
const emit = defineEmits<{ done: [font: AsciiFont | null | undefined] }>();

const SAMPLE = "@ d f . # | - + < > $ ) [ % ?";

// a saved font no longer installed stays listed, so the list shows what's chosen
const found = installedFonts();
const families = props.font && !found.includes(props.font.family) ? [props.font.family, ...found] : found;
const family = ref(props.font?.family ?? "");
const size = ref(props.font?.size ?? DEFAULT_FONT_SIZE);
const chosen = computed(() => (family.value ? { family: family.value, size: size.value } : null));
const sample = computed(() => (chosen.value ? { font: `${size.value}px "${family.value}", monospace` } : undefined));
// the game doesn't hear keys while this is open
const onKey = (e: KeyboardEvent) => {
  e.stopPropagation();
  // Return on a button presses it
  if (e.key === "Enter" && (e.target as Element).closest?.("button")) return;
  if (e.key === "Escape") emit("done", undefined);
  else if (e.key === "Enter") emit("done", chosen.value);
  else return;
  e.preventDefault();
};
const fontList = ref<HTMLSelectElement | null>(null);
onMounted(() => {
  window.addEventListener("keydown", onKey, true);
  // off whatever opened it, which Return would press again
  fontList.value?.focus();
});
onBeforeUnmount(() => window.removeEventListener("keydown", onKey, true));
</script>

<template>
  <div class="dialog-backdrop">
    <div class="dialog font-dialog" role="dialog" aria-label="ASCII map font">
      <div class="dialog-title">ASCII map font</div>
      <div class="font-choice">
        <select ref="fontList" v-model="family" aria-label="Font">
          <option value="">Default</option>
          <option v-for="f in families" :key="f" :value="f">{{ f }}</option>
        </select>
        <select v-model.number="size" aria-label="Size" :disabled="!family">
          <option v-for="s in FONT_SIZES" :key="s" :value="s">{{ s }}</option>
        </select>
      </div>
      <div class="font-sample" :style="sample">{{ SAMPLE }}</div>
      <div class="dialog-buttons">
        <button @click="emit('done', undefined)">Cancel</button>
        <button class="primary" @click="emit('done', chosen)">OK</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.font-choice {
  display: flex;
  gap: 8px;
}
.font-choice select:first-child {
  flex: 1;
}
.font-sample {
  font: bold 18px var(--mono);
  background: #000;
  color: #bfbfbf;
  padding: 10px;
  border-radius: 6px;
  white-space: pre;
  overflow: hidden;
}
</style>
