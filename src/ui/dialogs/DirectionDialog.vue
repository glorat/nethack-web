<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { ArrowChords, directionKey, type KeyLike } from "../../port/keys";
import { keyLike } from "../keyevent";
import { COLNO, ROWNO } from "../../port/state";

const props = defineProps<{
  query: string;
  /** The core's keys for W NW N NE E SE S SW down up. */
  directions: string;
}>();
const emit = defineEmits<{ done: [key: string | null] }>();

// the grid's squares as indices into directions, row by row; -1 is self
const GRID = [1, 2, 3, 0, -1, 4, 7, 6, 5];
const ARROWS = ["↖", "↑", "↗", "←", "", "→", "↙", "↓", "↘"];
// past the squares next to the hero, which are the ones being chosen between
const MARGIN = 8;

/** Where the hero is on screen, from the map's canvas; null if it isn't showing. */
function heroRect(): DOMRect | null {
  const canvas = document.querySelector<HTMLCanvasElement>(".map canvas");
  const at = canvas?.dataset.cursor?.split(",").map(Number);
  if (!canvas || !at) return null;
  const box = canvas.getBoundingClientRect();
  const width = box.width / COLNO;
  const height = box.height / ROWNO;
  return new DOMRect(box.left + at[0] * width, box.top + at[1] * height, width, height);
}

const panel = ref<HTMLDivElement | null>(null);
const chords = new ArrowChords();
const answer = (keys: KeyLike[]) => {
  if (!keys.length) return;
  // anything else is the core's to answer, as tty's: help for ?, a cursor for _, a complaint for the rest
  const code = directionKey(keys[0], props.directions);
  if (code !== null && code < 128) emit("done", String.fromCharCode(code));
};
const onKey = (e: KeyboardEvent) => {
  if (e.key === "Shift" || e.key === "Control" || e.key === "Alt" || e.key === "Meta") return;
  e.stopPropagation();
  if (e.metaKey) return;
  e.preventDefault();
  answer(chords.down(keyLike(e)));
};
const onRelease = () => answer(chords.up());

// beside the hero rather than over it, so the map around them stays visible, and again when a zoom
// or the window's size moves them
const place = () => {
  const el = panel.value;
  const hero = heroRect();
  if (!el || !hero) return;
  const { width, height } = el.getBoundingClientRect();
  const gap = hero.width + MARGIN;
  let left = hero.right + gap;
  if (left + width > window.innerWidth) left = hero.left - gap - width;
  const top = hero.top + hero.height / 2 - height / 2;
  el.style.left = `${Math.max(0, Math.min(left, window.innerWidth - width))}px`;
  el.style.top = `${Math.max(0, Math.min(top, window.innerHeight - height))}px`;
  el.style.transform = "none";
};
const resized = new ResizeObserver(place);
let scroller: Element | null = null;
// before the dialog is painted, or a fast key press is lost
onMounted(() => {
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("keyup", onRelease);
  window.addEventListener("blur", onRelease);
  place();
  const map = document.querySelector(".map canvas");
  if (map) resized.observe(map);
  window.addEventListener("resize", place);
  // a zoom scrolls the map as well
  scroller = document.querySelector(".map");
  scroller?.addEventListener("scroll", place);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKey, true);
  window.removeEventListener("keyup", onRelease);
  window.removeEventListener("blur", onRelease);
  resized.disconnect();
  window.removeEventListener("resize", place);
  scroller?.removeEventListener("scroll", place);
});

const grid = computed(() => GRID.map((d, n) => (d < 0 ? { key: ".", label: "Self", arrow: "" } : { key: props.directions[d], label: "", arrow: ARROWS[n] })));
const vertical = computed(() => [
  { key: props.directions[9], label: "Up", arrow: "" },
  { key: props.directions[8], label: "Down", arrow: "" },
]);
</script>

<template>
  <div class="dialog-backdrop clear">
    <div ref="panel" class="dialog direction-dialog" role="dialog">
      <div class="dialog-title">{{ query }}</div>
      <div class="direction-grid">
        <button v-for="(b, i) in grid" :key="i" class="direction" @click="emit('done', b.key)"><span class="direction-key">{{ b.key }}</span><span v-if="b.arrow" class="direction-arrow">{{ b.arrow }}</span><span v-if="b.label">{{ b.label }}</span></button>
      </div>
      <div class="direction-vertical">
        <button v-for="(b, i) in vertical" :key="i" class="direction" @click="emit('done', b.key)"><span class="direction-key">{{ b.key }}</span><span v-if="b.label">{{ b.label }}</span></button>
      </div>
      <div class="hint">s also means self, ? lists the directions, Esc cancels.</div>
      <div class="dialog-buttons">
        <button @click="emit('done', null)">Cancel</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.direction-dialog { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); min-width: 0; width: calc(3 * 64px + 2 * 6px + 28px + 2px); }
.direction-grid { display: grid; grid-template-columns: repeat(3, 64px); gap: 6px; }
.direction-vertical { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.direction-key { font-family: var(--mono); color: var(--muted); }
.direction-arrow { font-size: 18px; }
</style>
