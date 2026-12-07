<!-- Every one of the player's finished online games, newest first, to watch, share or delete. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import { homeAddress } from "../../port/modes";
import type { FinishedGame } from "../results";
import { useAccount } from "./account";
import { described } from "./finished-games";
import OnlineGameRow from "./OnlineGameRow.vue";
import { useSlow } from "./slow";

const account = useAccount();
// while a sign-in finishes, the games shown would still be the last player's
const games = computed(() => (account.finished && !account.finishing ? [...account.finished].sort((a, b) => b.endedAt - a.endedAt) : null));
const failed = computed(() => !account.finishing && (account.unreachable || account.finishedFailed));
// a refused account says so above every page
const slow = useSlow(() => games.value === null && !failed.value && !account.refused);

const note = ref("");
const heading = ref<HTMLHeadingElement | null>(null);
const gone = (deleted: FinishedGame) => {
  note.value = `Deleted ${described(deleted)}. You have a sad feeling for a moment, then it passes.`;
  // the row that held focus has gone
  heading.value?.focus();
};
</script>

<template>
  <main class="page-main">
    <div class="page-head">
      <h1>Your Games</h1>
    </div>
    <p v-if="games === null && failed" class="empty" role="alert">Can't reach the server right now. Try again in a moment.</p>
    <p v-else-if="games === null && slow" class="empty" role="status">Loading…</p>
    <p v-else-if="games?.length === 0 && !note">You haven't finished an online game yet. <a :href="homeAddress('online')">Play</a></p>
    <section v-else-if="games" class="frame landing-device" aria-labelledby="your-games">
      <h2 ref="heading" class="frame-label" id="your-games" tabindex="-1">Finished games</h2>
      <!-- there from the start, so screen readers announce what it comes to say -->
      <p role="status" :class="note ? undefined : 'visually-hidden'">{{ note }}</p>
      <ol class="device-scores online-scores">
        <OnlineGameRow v-for="g in games" :key="g.game" :game="g" @deleted="gone(g)" @shared="(n) => (note = n)" />
      </ol>
    </section>
  </main>
</template>

<style scoped>
.online-scores li { grid-template-columns: 6em 1fr auto auto; }
@media (max-width: 900px) {
  .online-scores li { grid-template-columns: 6.5em 1fr; }
}
</style>
