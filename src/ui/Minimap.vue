<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { COLNO, ROWNO, type GameState } from "../port/state";
import { MAP_BACKGROUND, symbolColor } from "./ascii";

const props = defineProps<{
  state: GameState;
  /** The part of the map in view, in squares. */
  view: { x: number; y: number; width: number; height: number };
  /** Brings the square to the middle of the view. */
  onGo: (x: number, y: number) => void;
}>();

const SQUARE = 4;
// floor and corridors are most of the map, so they recede and what stands on them shows
const QUIET = new Set([".", "#", "·", "░"]);

const canvas = ref<HTMLCanvasElement | null>(null);

const draw = () => {
  const ctx = canvas.value?.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = MAP_BACKGROUND;
  ctx.fillRect(0, 0, COLNO * SQUARE, ROWNO * SQUARE);
  for (const c of props.state.map) {
    if (!c || c.symbol === " " || c.symbol === "") continue;
    ctx.globalAlpha = QUIET.has(c.symbol) ? 0.45 : 1;
    ctx.fillStyle = symbolColor(c.color, c.customColor);
    ctx.fillRect(c.x * SQUARE, c.y * SQUARE, SQUARE, SQUARE);
  }
  ctx.globalAlpha = 1;
  const { cursor } = props.state;
  if (cursor) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(cursor.x * SQUARE - 1, cursor.y * SQUARE - 1, SQUARE + 2, SQUARE + 2);
  }
  const { x, y, width, height } = props.view;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x * SQUARE + 0.5, y * SQUARE + 0.5, width * SQUARE - 1, height * SQUARE - 1);
};
onMounted(draw);
watch([() => props.state.map, () => props.state.cursor, () => props.view], draw, { flush: "post" });

let dragging = false;
const go = (e: PointerEvent) => {
  const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
  props.onGo((e.clientX - rect.left) / SQUARE, (e.clientY - rect.top) / SQUARE);
};
const down = (e: PointerEvent) => {
  dragging = true;
  (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
  go(e);
};
const moved = (e: PointerEvent) => {
  if (dragging) go(e);
};
const up = () => (dragging = false);
</script>

<template>
  <canvas
    ref="canvas"
    class="minimap"
    aria-label="Map overview"
    :width="COLNO * SQUARE"
    :height="ROWNO * SQUARE"
    @pointerdown="down"
    @pointermove="moved"
    @pointerup="up"
    @pointercancel="up"
  />
</template>

<style scoped>
.minimap {
  position: absolute; right: 12px; bottom: 44px; cursor: crosshair; touch-action: none;
  border: 1px solid var(--border); border-radius: 4px; opacity: 0.9;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5);
}
</style>
