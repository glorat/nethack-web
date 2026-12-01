<!-- Everyone's best online games, as the server's replay scored them: the top few, and the way to the rest. -->
<script setup lang="ts">
import { ref, watch } from "vue";
import { afterPlayer, ascended, type LeaderboardEntry } from "../results";
import { loadLeaderboard } from "../server/api";
import { shareAddress } from "../share";
import { playerAddress, scoresAddress } from "../../port/modes";

/** The home shows the top of the list; the rest is on the high scores page. */
const SHOWN = 10;

const props = defineProps<{ reload: number }>();

const endedOn = (at: number) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" });
const entries = ref<LeaderboardEntry[] | null>(null);
watch(
  () => props.reload,
  () =>
    loadLeaderboard().then(
      (found) => (entries.value = found),
      (e) => console.warn("couldn't load the leaderboard", e),
    ),
  { immediate: true },
);
const classOf = (entry: LeaderboardEntry) => [ascended(entry.result) && "ascended", entry.yours && "yours"].filter(Boolean).join(" ") || undefined;
</script>

<template>
  <section v-if="entries" class="frame landing-device" aria-labelledby="high-scores">
    <h2 class="frame-label" id="high-scores">High scores</h2>
    <template v-if="entries.length">
      <div class="leaderboard-head" aria-hidden="true">
        <small>No</small>
        <small>Points</small>
        <small>Name</small>
      </div>
      <ol class="device-scores leaderboard">
        <li v-for="(entry, i) in entries.slice(0, SHOWN)" :key="i" :class="classOf(entry)">
          <small>{{ i + 1 }}</small>
          <strong>{{ entry.result.points?.toLocaleString() ?? "–" }}</strong>
          <!-- the rest of the line opens the game -->
          <span><a v-if="entry.handle" :href="playerAddress(entry.handle)">{{ entry.handle }}</a><template v-else>Anonymous</template>{{ afterPlayer(entry).startsWith("(") ? " " : "" }}<a v-if="entry.game" :href="shareAddress('', entry.game)">{{ afterPlayer(entry) }}</a><template v-else>{{ afterPlayer(entry) }}</template><em v-if="entry.yours"> (yours)</em></span>
          <small>{{ entry.endedAt !== undefined ? endedOn(entry.endedAt) : null }}</small>
        </li>
      </ol>
      <a class="more-link" :href="scoresAddress()">All High Scores</a>
    </template>
    <p v-else>No one is on the high scores yet. You hear the footsteps of a guard on patrol.</p>
  </section>
</template>
