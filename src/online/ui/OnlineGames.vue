<!-- The player's finished online games, with each one's result once the server has replayed it, and a way to delete each. -->
<script setup lang="ts">
import { ref } from "vue";
import type { FinishedGame } from "../results";
import { described } from "./finished-games";
import OnlineGameRow from "./OnlineGameRow.vue";

const SHOWN = 10;

defineProps<{ games: FinishedGame[] | null }>();

const note = ref("");
const heading = ref<HTMLHeadingElement | null>(null);
const gone = (deleted: FinishedGame) => {
  note.value = `Deleted ${described(deleted)}. You have a sad feeling for a moment, then it passes.`;
  // the row that held focus has gone
  heading.value?.focus();
};
</script>

<template>
  <section v-if="games?.length || note" class="frame landing-device finished-games" aria-labelledby="finished-games">
    <h2 ref="heading" class="frame-label" id="finished-games" tabindex="-1">Your finished games</h2>
    <!-- there from the start, so screen readers announce what it comes to say -->
    <p role="status" :class="note ? undefined : 'visually-hidden'">{{ note }}</p>
    <ol v-if="games?.length" class="device-scores online-scores">
      <OnlineGameRow v-for="g in games.slice(0, SHOWN)" :key="g.game" :game="g" @deleted="gone(g)" @shared="(n) => (note = n)" />
    </ol>
  </section>
</template>

<style scoped>
.online-scores li {
  grid-template-columns: 6em 1fr auto auto;
}
@media (max-width: 900px) {
  .online-scores li {
    grid-template-columns: 6.5em 1fr;
  }
}
</style>
