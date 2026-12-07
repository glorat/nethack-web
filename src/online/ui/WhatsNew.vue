<!-- The newest changes, until the player closes them; back only once something newer comes. -->
<script setup lang="ts">
import { ref } from "vue";
import { newsAddress } from "../../port/modes";
import { keepSeenNews, NEWS, seenNews, unseenNews } from "../whats-new";

const props = defineProps<{ returning: boolean }>();
const emit = defineEmits<{ closed: [] }>();

const seen = seenNews();
if (seen === null && !props.returning && NEWS[0]) keepSeenNews(NEWS[0].date);
const group = ref(unseenNews(NEWS, seen, props.returning));

function close() {
  if (group.value) keepSeenNews(group.value.date);
  group.value = null;
  emit("closed");
}
</script>

<template>
  <section v-if="group" class="frame landing-panel whats-new" aria-labelledby="whats-new">
    <h2 class="frame-label" id="whats-new">What's new</h2>
    <button type="button" class="whats-new-close" aria-label="Close What's new" @click="close">✕</button>
    <ul>
      <li v-for="(change, i) in group.changes" :key="i">{{ change }}</li>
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
