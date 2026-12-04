<!-- The tombstone of the player's latest finished online game that has a result. -->
<script setup lang="ts">
import { computed } from "vue";
import type { FinishedGame } from "../results";
import Grave from "../../ui/landing/Grave.vue";

const props = defineProps<{ games: FinishedGame[] | null; canSignIn: boolean }>();
const emit = defineEmits<{ signIn: [] }>();

const latest = computed(() => props.games?.reduce<FinishedGame | null>((a, g) => (a && a.endedAt >= g.endedAt ? a : g), null));
</script>

<template>
  <section v-if="latest?.result" class="frame landing-device" aria-labelledby="last-online-game">
    <h2 class="frame-label" id="last-online-game">Your last game</h2>
    <Grave :who="latest.name" :points="latest.result.points" :death="latest.result.death" :year="new Date(latest.endedAt).getFullYear()" />
    <div v-if="canSignIn" class="last-game-sign-in">
      <p>It's public as Anonymous. Sign in to put your handle on it.</p>
      <button type="button" @click="emit('signIn')">Sign In…</button>
    </div>
  </section>
</template>

<style scoped>
.last-game-sign-in {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: baseline;
  margin-top: 12px;
}
</style>
