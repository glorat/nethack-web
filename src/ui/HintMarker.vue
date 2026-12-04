<!-- A hint's "?" beside what it's about, while the player hasn't seen it. -->
<script setup lang="ts">
import { computed, inject } from "vue";
import { type HintId, tipParts } from "../port/hints";
import { HINTS_KEY } from "./hints";

const props = defineProps<{ id: HintId | null }>();

const hints = inject(HINTS_KEY)!;
const shown = computed(() => hints.marker(props.id));
</script>

<template>
  <!-- mousedown kept from focusing it, so Enter after a click plays rather than pressing this again -->
  <button
    v-if="shown"
    type="button"
    class="hint-marker"
    :aria-label="`Hint: ${tipParts(shown.tip)
      .map((p) => p.text)
      .join('')}`"
    v-bind="shown.attrs"
    @mousedown.prevent
  >
    ?
  </button>
</template>

<style scoped>
/* a bigger target than it looks, for a finger */
.hint-marker::after {
  content: "";
  position: absolute;
  inset: -6px;
  border-radius: 50%;
}
@media (prefers-reduced-motion: reduce) {
  .hint-marker {
    animation: none;
    outline: 2px solid rgba(255, 255, 255, 0.7);
    outline-offset: 1px;
  }
}
</style>
