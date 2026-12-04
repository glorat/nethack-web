<script setup lang="ts">
import { computed } from "vue";
import type { MenuItem } from "../protocol";
import { tileBox, tileStyle, type TileSheet } from "../tiles";
import { textStyle } from "./colors";
import { headingStyle } from "./menu-style";

const props = defineProps<{ items: MenuItem[]; sheet: TileSheet; width: number }>();
const emit = defineEmits<{
  choose: [letter: string];
  hide: [];
  /** While its left edge is dragged; done when the drag ends. */
  resize: [width: number, done: boolean];
}>();

/** `bottom`: below the list, kept in place as it scrolls. */
defineSlots<{ bottom?(): unknown }>();

const ICON = 24;

const icon = computed(() => tileBox(props.sheet, ICON, ICON));
const drag = (e: PointerEvent) => {
  if (e.button !== 0) return;
  const handle = e.currentTarget as HTMLElement;
  const startX = e.clientX;
  const width = props.width;
  let last = width;
  handle.setPointerCapture(e.pointerId);
  const move = (m: PointerEvent) => emit("resize", (last = width + startX - m.clientX), false);
  // however the drag ends, the width it reached is kept
  const end = () => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("lostpointercapture", end);
    emit("resize", last, true);
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("lostpointercapture", end);
};
</script>

<template>
  <!-- outside the sidebar, whose list scrolls; mouse-only, as Cocoa's is -->
  <div class="inv-resize" aria-hidden="true" @pointerdown="drag" />
  <aside class="inventory" :style="{ width: `${width}px` }">
    <div class="inv-list">
      <h2>Inventory<button class="hide-inventory" aria-label="Hide Inventory" @click="emit('hide')">Hide</button></h2>
      <template v-for="(item, i) in items" :key="i">
        <h3 v-if="item.identifier === 0" class="inv-heading" :style="headingStyle(item)">{{ item.text }}</h3>
        <button v-else class="inv-item" :title="item.text" @click="emit('choose', item.accelerator)">
          <span class="inv-icon" :style="{ width: `${icon.width}px`, height: `${icon.height}px`, ...tileStyle(sheet, item.tile, icon.width, icon.height) }" /><span class="inv-letter">{{
            item.accelerator
          }}</span
          ><span class="inv-text" :style="textStyle(item.color, item.attr)">{{ item.text }}</span>
        </button>
      </template>
    </div>
    <slot name="bottom" />
  </aside>
</template>

<style scoped>
/* over the sidebar's edge, clear of the map's scrollbar */
.inv-resize {
  flex: none;
  width: 6px;
  margin-right: -6px;
  position: relative;
  z-index: 1;
  cursor: col-resize;
  touch-action: none;
}
.hide-inventory {
  font-size: calc(11px * var(--text-scale));
  font-weight: 400;
  padding: 1px 8px;
}
.inv-heading {
  font-size: calc(11px * var(--text-scale));
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
  margin: 10px 12px 2px;
}
.inv-text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
