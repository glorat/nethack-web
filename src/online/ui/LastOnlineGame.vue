<!-- The tombstone of the player's latest finished online game that has a result. -->
<script setup lang="ts">
import { computed } from "vue";
import { type FinishedGame, gameWatchAddress } from "../results";
import { described } from "./finished-games";
import Grave from "../../ui/landing/Grave.vue";

const props = defineProps<{ games: FinishedGame[] | null; canSignIn: boolean }>();
const emit = defineEmits<{ signIn: [] }>();

const latest = computed(() => props.games?.reduce<FinishedGame | null>((a, g) => (a && a.endedAt >= g.endedAt ? a : g), null));
</script>

<template>
  <section v-if="latest?.result" class="frame landing-device" aria-labelledby="last-online-game">
    <h2 class="frame-label" id="last-online-game">Your last game</h2>
    <a class="grave-link" :href="gameWatchAddress(latest.game)" :aria-label="`Watch ${described(latest)}: ${[latest.result.points !== undefined && `${latest.result.points.toLocaleString()} points`, latest.result.death].filter(Boolean).join(', ')}`"
      ><Grave :who="latest.name" :points="latest.result.points" :death="latest.result.death" :year="new Date(latest.endedAt).getFullYear()"
    /></a>
    <div v-if="canSignIn" class="last-game-sign-in">
      <p>It's public as Anonymous. Sign in to put your handle on it.</p>
      <button type="button" @click="emit('signIn')">Sign In…</button>
    </div>
  </section>
</template>

<style scoped>
.grave-link { display: block; color: inherit; text-decoration: none; }
.grave-link:hover :deep(.grave) { color: var(--bright); }
.last-game-sign-in { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: baseline; margin-top: 12px; }
</style>
