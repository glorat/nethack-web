<script setup lang="ts">
import { computed } from "vue";
import { comingBackHint, comingBackShare, comingBackTurn } from "../port/coming-back";
import type { ComingBack } from "../protocol";

const props = defineProps<{ progress: ComingBack; online: boolean }>();

const share = computed(() => comingBackShare(props.progress));
const hint = computed(() => comingBackHint(props.progress, props.online));
</script>

<template>
  <div class="dialog coming-back">
    <div class="dialog-title" id="coming-back-title" role="status">Returning to your game</div>
    <div class="meter-bar" role="progressbar" aria-labelledby="coming-back-title" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="share">
      <div class="meter-fill" :style="{ width: `${share}%` }" />
    </div>
    <div class="coming-back-turn">{{ comingBackTurn(progress) }}</div>
    <p v-if="hint" class="hint">{{ hint }}</p>
  </div>
</template>
