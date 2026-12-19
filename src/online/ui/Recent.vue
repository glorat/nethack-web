<!-- The online games finished most recently, whoever played them. -->
<script setup lang="ts">
import { computed } from "vue";
import { scoresAddress } from "../../port/modes";
import type { Recent } from "../server/public-data";
import { useRecent } from "./queries";
import { useSlow } from "./slow";
import ScoreTable from "./ScoreTable.vue";

defineProps<{ yourHandle: string | null }>();

const { data, error, isLoading } = useRecent();
const games = computed((): Recent | "failed" | undefined => data.value ?? (error.value ? "failed" : undefined));
const slow = useSlow(() => games.value === undefined && isLoading.value);
</script>

<template>
  <main class="page-main">
    <div class="page-head">
      <h1>Recent Games</h1>
      <a :href="scoresAddress()">All High Scores</a>
    </div>
    <section class="frame" aria-labelledby="recent-label">
      <h2 class="frame-label" id="recent-label">Latest first</h2>
      <template v-if="games !== undefined">
        <p v-if="games === 'failed'" class="empty" role="alert">Can't reach the server right now. Try again in a moment.</p>
        <ScoreTable v-else-if="games.entries.length" :rows="games.entries" player :at="games.at" :your-handle="yourHandle" />
        <p v-else class="empty">No one has finished a game yet.</p>
      </template>
      <p v-else-if="slow" class="empty" role="status">Loading…</p>
    </section>
  </main>
</template>
