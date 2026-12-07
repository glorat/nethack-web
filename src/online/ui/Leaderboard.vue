<!-- Everyone's best online games, as the server's replay scored them: the top few, and the way to the rest. -->
<script setup lang="ts">
import { computed } from "vue";
import { countsOf } from "../live";
import { afterPlayer, ascended, type LeaderboardEntry } from "../results";
import { useLeaderboard, useLive } from "./queries";
import { useSlow } from "./slow";
import { shareAddress } from "../share";
import { firstsAddress, playerAddress, playingAddress, scoresAddress } from "../../port/modes";

/** The home shows the top of the list; the rest is on the high scores page. */
const SHOWN = 10;

const endedOn = (at: number) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" });
const { data, isLoading } = useLeaderboard();
const { data: live } = useLive();
const entries = computed(() => data.value ?? null);
const slow = useSlow(() => !entries.value && isLoading.value);
// only ever good news: with no one playing, or no answer, it says nothing
const playing = computed(() => (live.value ? countsOf(live.value).playing : 0));
const classOf = (entry: LeaderboardEntry) => [ascended(entry.result) && "ascended", entry.yours && "yours"].filter(Boolean).join(" ") || undefined;
</script>

<template>
  <section v-if="entries || slow" class="frame landing-device" aria-labelledby="high-scores">
    <h2 class="frame-label" id="high-scores">High scores</h2>
    <p v-if="playing" class="live-line"><span class="live-dot" aria-hidden="true">●</span> <strong>{{ playing.toLocaleString() }}</strong> playing now · <a :href="playingAddress()">See who</a></p>
    <p v-if="!entries" class="empty" role="status">Loading…</p>
    <template v-else-if="entries.length">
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
    </template>
    <p v-else>No one is on the high scores yet. You hear the footsteps of a guard on patrol.</p>
    <p v-if="entries" class="more-links"><a v-if="entries.length" :href="scoresAddress()">All High Scores</a><a :href="firstsAddress()">Firsts</a></p>
  </section>
</template>

<style scoped>
.live-line { margin: 0 0 6px; font-size: 13px; }
.live-line strong { color: var(--bright); font-weight: 600; }
.live-dot { color: var(--online); }
.leaderboard-head { color: var(--muted); font-size: 12.5px; padding: 2px 0; }
.leaderboard-head small:nth-child(2) { text-align: right; padding-right: 8px; }
.more-links { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 10px 0 0; }
</style>
