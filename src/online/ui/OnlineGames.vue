<!-- The player's latest finished online games, each opening its game, and the way to all of them. -->
<script setup lang="ts">
import { computed } from "vue";
import { gamesAddress } from "../../port/modes";
import { ascended, type FinishedGame, gameWatchAddress, outcome } from "../results";
import { endedOn } from "./finished-games";

const SHOWN = 5;

const props = defineProps<{ games: FinishedGame[] | null }>();

const latest = computed(() => (props.games ? [...props.games].sort((a, b) => b.endedAt - a.endedAt).slice(0, SHOWN) : []));
</script>

<template>
  <section v-if="latest.length" class="frame landing-device" aria-labelledby="your-games">
    <h2 class="frame-label" id="your-games">Your games</h2>
    <ol class="device-scores your-games">
      <li v-for="g in latest" :key="g.game" :class="ascended(g.result) ? 'ascended' : undefined">
        <strong>{{ g.result?.points !== undefined ? g.result.points.toLocaleString() : "–" }}</strong>
        <span><a :href="gameWatchAddress(g.game)">{{ outcome(g) }}</a></span>
        <small>{{ endedOn(g.endedAt) }}</small>
      </li>
    </ol>
    <p class="more-links"><a :href="gamesAddress()">All Your Games</a></p>
  </section>
</template>

<style scoped>
/* the column is narrow, so the date goes under the game */
.your-games li { grid-template-columns: 6em 1fr; }
.your-games small { grid-column: 2; }
.more-links { margin: 10px 0 0; }
</style>
