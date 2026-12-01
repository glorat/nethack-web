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
  <button v-if="shown" type="button" class="hint-marker" :aria-label="`Hint: ${tipParts(shown.tip).map((p) => p.text).join('')}`" v-bind="shown.attrs" @mousedown.prevent>?</button>
</template>
