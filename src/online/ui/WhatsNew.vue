<!-- The newest changes, until the player closes them; back only once something newer comes. A first visit has nothing new. -->
<script setup lang="ts">
import { ref } from "vue";
import { newsAddress } from "../../port/modes";
import news from "../whats-new.yaml";

const props = defineProps<{ returning: boolean }>();
const emit = defineEmits<{ closed: [] }>();

const KEY = "nethack.whatsNewSeen";
const newest = news[0];
let seen: string | null = null;
try {
  seen = localStorage.getItem(KEY) ?? (props.returning ? "" : newest.date);
  localStorage.setItem(KEY, seen);
} catch {}
const shown = ref(seen !== null && newest.date > seen);

function close() {
  try {
    localStorage.setItem(KEY, newest.date);
  } catch {}
  shown.value = false;
  emit("closed");
}
</script>

<template>
  <section v-if="shown" class="frame landing-panel whats-new" aria-labelledby="whats-new">
    <h2 class="frame-label" id="whats-new">What's new</h2>
    <button type="button" class="whats-new-close" aria-label="Close What's new" @click="close">✕</button>
    <ul>
      <li v-for="(change, i) in newest.changes" :key="i">{{ change }}</li>
    </ul>
    <a :href="newsAddress()">See all</a>
  </section>
</template>

<style scoped>
.whats-new ul { margin: 0 0 8px; padding-left: 18px; }
.whats-new li + li { margin-top: 4px; }
.whats-new a { color: var(--link); }
.whats-new-close { position: absolute; top: 6px; right: 6px; padding: 2px 6px; border: 0; background: none; color: var(--muted); font-size: 14px; cursor: pointer; }
.whats-new-close:hover { color: var(--bright); }
@media (pointer: coarse) {
  .whats-new-close { top: 0; right: 0; min-width: 44px; }
}
</style>
