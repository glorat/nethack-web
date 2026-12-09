<script setup lang="ts">
import { ref, watch } from "vue";
import type { Walk } from "../port/walk";
import type { Shown } from "./shown";
import { slideAlong } from "./slide";

/** A square's worth of the map that holds what's drawn in it on its square, or slides it along a walk ending there. */
const props = defineProps<{
  x: number;
  y: number;
  width: number;
  height: number;
  walk: Shown<Walk> | null;
}>();

const el = ref<HTMLElement | null>(null);
// its own slide only: a lunge or shake inside it goes on as it slides
watch([() => props.walk, el], ([walk, el]) => {
  if (!el) return;
  for (const a of el.getAnimations()) a.cancel();
  if (walk) slideAlong(el, walk);
});
</script>

<template>
  <div ref="el" class="square-slide" :style="{ width: `${width}px`, height: `${height}px`, transform: `translate(${x * 100}%, ${y * 100}%)` }">
    <slot />
  </div>
</template>

<style scoped>
.square-slide { position: absolute; left: 0; top: 0; pointer-events: none; }
.square-slide > :slotted(canvas) { display: block; }
</style>
