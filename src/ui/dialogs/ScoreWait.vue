<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { waitShown } from "./score-wait";

const props = defineProps<{ startedAt: number; expectedMs: number; label: string }>();

const now = ref(Date.now());
const timer = setInterval(() => (now.value = Date.now()), 100);
onBeforeUnmount(() => clearInterval(timer));
const shown = computed(() => Math.round(100 * waitShown(now.value - props.startedAt, props.expectedMs)));
</script>

<template>
  <div class="score-wait">
    <div id="score-wait-label">{{ label }}</div>
    <div class="meter-bar" role="progressbar" aria-labelledby="score-wait-label" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="shown">
      <div class="meter-fill" :style="{ width: `${shown}%` }" />
    </div>
  </div>
</template>
