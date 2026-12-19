<!-- Every online game in progress, by how recently it was played. -->
<script setup lang="ts">
import { computed } from "vue";
import { playerAddress, scoresAddress } from "../../port/modes";
import { countsLine, lastSeen, LIVE_STATES, type LiveState, started, stateOf } from "../live";
import { gameWatchAddress } from "../results";
import type { Live } from "../server/public-data";
import { useLive } from "./queries";
import { useSlow } from "./slow";

const GROUPS: Record<LiveState, { label: string; note: string }> = {
  playing: { label: "Playing", note: "A move in the last 10 minutes" },
  idle: { label: "Idle", note: "No move for 10 minutes to an hour" },
  away: { label: "Away", note: "No move for over an hour. The player can still come back to it." },
};

const { data, error, isLoading } = useLive();
const found = computed((): Live | "failed" | undefined => data.value ?? (error.value ? "failed" : undefined));
const slow = useSlow(() => found.value === undefined && isLoading.value);
const groups = computed(() => (found.value && found.value !== "failed" ? LIVE_STATES.map((s) => ({ state: s, ...GROUPS[s], games: (found.value as Live).games.filter((g) => stateOf(g, found.value as Live) === s) })).filter((g) => g.games.length) : []));
</script>

<template>
  <main class="page-main">
    <div class="page-head">
      <h1>Games in Progress</h1>
      <a :href="scoresAddress()">All High Scores</a>
    </div>
    <p class="live-note">Online games played in the last day that haven't ended. A new game shows up a few minutes after it starts. Reload the page to see the latest.</p>
    <template v-if="found !== undefined">
      <p v-if="found === 'failed'" class="empty" role="alert">Can't reach the server right now. Try again in a moment.</p>
      <template v-else>
        <p class="live-counts">{{ countsLine(found) }}</p>
        <section v-for="g in groups" :key="g.state" class="frame" :aria-labelledby="`live-${g.state}`">
          <h2 class="frame-label" :id="`live-${g.state}`">{{ g.label }}</h2>
          <p class="live-note">{{ g.note }}</p>
          <div class="live-head" aria-hidden="true"><small>Player</small><small>Started</small><small>Last seen</small><span></span></div>
          <ol class="device-scores live-games">
            <li v-for="game in g.games" :key="game.game">
              <span><a v-if="game.handle" :href="playerAddress(game.handle)">{{ game.handle }}</a><template v-else>Anonymous</template></span>
              <span><span class="visually-hidden">Started </span>{{ started(game, found) }}</span>
              <small><span class="visually-hidden">Last seen </span>{{ lastSeen(game, found) }}</small>
              <a class="watch" :href="gameWatchAddress(game.game)" :aria-label="`Watch ${game.handle ?? 'Anonymous'}'s game, started ${started(game, found)}`">Watch</a>
            </li>
          </ol>
        </section>
      </template>
    </template>
    <p v-else-if="slow" class="empty" role="status">Loading…</p>
  </main>
</template>

<style scoped>
.page-main { max-width: 760px; }
.live-note { margin: 0; color: var(--muted); font-size: 12.5px; }
.frame .live-note { margin-bottom: 6px; }
.live-counts { margin: 0; color: var(--bright); }
.live-games li, .live-head { display: grid; grid-template-columns: minmax(0, 1fr) 9em 10em 3.5em; gap: 8px; }
.live-head { color: var(--muted); font-size: 12px; }
.live-games small, .live-head small:nth-child(3), .live-games .watch { text-align: right; }
@media (max-width: 480px) {
  .live-games li, .live-head { grid-template-columns: minmax(0, 1fr) 8em 3.5em; row-gap: 0; }
  .live-games small { grid-column: 1 / -1; grid-row: 2; text-align: left; }
  .live-head small:nth-child(3) { display: none; }
}
</style>
