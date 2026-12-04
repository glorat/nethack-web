<!-- The player's online games still in flight, the latest played first. -->
<script setup lang="ts">
import { computed } from "vue";
import { type GameSummary, onlineAddress } from "../session";

const props = defineProps<{ games: GameSummary[] }>();

const playedOn = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const sorted = computed(() => [...props.games].sort((a, b) => b.lastPlayedAt - a.lastPlayedAt));
</script>

<template>
  <section class="frame landing-device" aria-labelledby="in-progress">
    <h2 class="frame-label" id="in-progress">Your games in progress</h2>
    <ol class="device-scores in-progress">
      <li v-for="g in sorted" :key="g.game">
        <strong>{{ g.name }}</strong>
        <small>Last played {{ playedOn(g.lastPlayedAt) }}</small>
        <a :href="onlineAddress(g.name, g.game)" :aria-label="`Continue ${g.name}, last played ${playedOn(g.lastPlayedAt)}`">Continue</a>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.in-progress li {
  grid-template-columns: 1fr auto auto;
  align-items: baseline;
}
@media (max-width: 900px) {
  .in-progress li {
    grid-template-columns: 1fr auto;
  }
  .in-progress small {
    grid-column: 1;
    grid-row: 2;
  }
}
</style>
