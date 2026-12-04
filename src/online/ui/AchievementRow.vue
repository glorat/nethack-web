<script setup lang="ts">
import type { Shown } from "../achievements";
import { gameWatchAddress } from "../results";

defineProps<{ a: Shown }>();

const earnedOn = (at: number) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" });
</script>

<template>
  <li :class="a.earned ? 'earned' : 'locked'">
    <strong>{{ a.name }}</strong>
    <span>{{ a.description }}</span>
    <small v-if="a.earned"
      >{{ `${earnedOn(a.earned.at)}, turn ${a.earned.turn.toLocaleString()} · ` }}<a :href="gameWatchAddress(a.earned.game)" :aria-label="`Watch the game that earned ${a.name}`">Watch</a></small
    >
    <small v-else>Not yet</small>
  </li>
</template>
