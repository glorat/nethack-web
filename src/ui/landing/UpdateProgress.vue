<!-- How a download of the site is going: `text` says where it's got, a bar shows how far, and Try Again follows a failure. `quiet` where something around it is already announced. -->
<script setup lang="ts">
import { computed, useId } from "vue";
import type { SiteUpdate } from "../../port/site-update";

const props = defineProps<{ update: SiteUpdate; text: string; retry: () => void; quiet?: boolean }>();

const id = useId();
const share = computed(() => (props.update.stage === "downloading" ? props.update.share : null));
const percent = computed(() => (share.value === null ? "" : (share.value / 100).toLocaleString(undefined, { style: "percent" })));
</script>

<template>
  <span class="update-progress">
    <!-- announced as it changes stage, not at every step of the bar -->
    <span :id="id" :role="quiet ? undefined : 'status'">{{ text }}</span>
    <span v-if="update.stage === 'downloading'" class="update-meter">
      <span class="update-bar" role="progressbar" :aria-labelledby="id" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="share ?? undefined">
        <span class="update-fill" :style="{ width: `${share ?? 0}%` }" />
      </span>
      <span class="update-share" aria-hidden="true">{{ percent }}</span>
    </span>
    <button v-if="update.stage === 'failed'" type="button" class="update-retry" @click="retry">Try Again</button>
  </span>
</template>

<style scoped>
.update-progress { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.update-meter { display: flex; flex: 1 0 100%; align-items: center; gap: 10px; }
.update-bar { position: relative; flex: 1; max-width: 360px; height: 6px; background: var(--rule); overflow: hidden; }
.update-fill { position: absolute; inset: 0 auto 0 0; background: var(--mode); transition: width 0.25s linear; }
.update-share { min-width: 4ch; color: var(--muted); font-size: 12.5px; font-variant-numeric: tabular-nums; }
.update-retry { padding: 4px 14px; background: none; border-color: var(--field-border); color: var(--bright); font: inherit; }
@media (prefers-reduced-motion: reduce) { .update-fill { transition: none; } }
</style>
