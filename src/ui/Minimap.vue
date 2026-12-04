<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { minimapFills, type Viewport } from "../port/minimap";
import { COLNO, ROWNO, type GameState } from "../port/state";
import { MAP_BACKGROUND } from "./ascii";

const props = defineProps<{
  state: GameState;
  view: Viewport;
  /** The width it may take, in CSS pixels. */
  width: number;
  /** Brings the square to the middle of the map's view. */
  onGo: (x: number, y: number) => void;
}>();

// browser zoom and a move to another screen change it, and both fire a resize
const pixelRatio = ref(devicePixelRatio);
const rescaled = () => (pixelRatio.value = devicePixelRatio);
onMounted(() => window.addEventListener("resize", rescaled));
onBeforeUnmount(() => window.removeEventListener("resize", rescaled));
// whole device pixels a square, so every square is the same size and sharp
const square = computed(() => Math.max(1, Math.floor((props.width * pixelRatio.value) / COLNO)));
const cssWidth = computed(() => (COLNO * square.value) / pixelRatio.value);

const canvas = ref<HTMLCanvasElement | null>(null);

const draw = () => {
  const ctx = canvas.value?.getContext("2d");
  if (!ctx) return;
  const size = square.value;
  ctx.fillStyle = MAP_BACKGROUND;
  ctx.fillRect(0, 0, COLNO * size, ROWNO * size);
  for (const { x, y, color, hero } of minimapFills(props.state.map)) {
    ctx.fillStyle = color;
    const grow = hero ? Math.ceil(size / 4) : 0;
    ctx.fillRect(x * size - grow, y * size - grow, size + 2 * grow, size + 2 * grow);
  }
  const { x, y, width, height } = props.view;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
  // a whole number of device pixels, centred on them, keeps the line sharp
  ctx.lineWidth = Math.max(1, Math.round(pixelRatio.value));
  const inset = ctx.lineWidth / 2;
  ctx.strokeRect(x * size + inset, y * size + inset, width * size - 2 * inset, height * size - 2 * inset);
};
onMounted(draw);
watch([() => props.state.map, () => props.view, square], draw, { flush: "post" });

let dragging = false;
const go = (e: PointerEvent) => {
  const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
  props.onGo(((e.clientX - rect.left) / rect.width) * COLNO, ((e.clientY - rect.top) / rect.height) * ROWNO);
};
const down = (e: PointerEvent) => {
  if (e.button !== 0) return;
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
    :width="COLNO * square"
    :height="ROWNO * square"
    :style="{ width: `${cssWidth}px` }"
    @pointerdown="down"
    @pointermove="moved"
    @pointerup="up"
    @pointercancel="up"
  />
</template>

<style scoped>
.minimap {
  display: block;
  flex: none;
  margin: 8px auto;
  cursor: crosshair;
  touch-action: none;
}
</style>
