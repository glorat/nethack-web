<!-- Every online game in progress, by how recently it was played. -->
<script setup lang="ts">
import { computed } from "vue";
import { playerAddress, scoresAddress } from "../../port/modes";
import { countsLine, lastSeen, started } from "../live";
import { type Live, LIVE_STATES, type LiveState } from "../server/public-data";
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
const groups = computed(() => (found.value && found.value !== "failed" ? LIVE_STATES.map((s) => ({ state: s, ...GROUPS[s], games: (found.value as Live).games.filter((g) => g.state === s) })).filter((g) => g.games.length) : []));
const unlisted = computed(() => (found.value && found.value !== "failed" ? found.value.counts.playing + found.value.counts.idle + found.value.counts.away - found.value.games.length : 0));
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
        <p class="live-counts">{{ `${countsLine(found)}${found.players ? ` · ${found.players.toLocaleString()} ${found.players === 1 ? "player" : "players"}` : ""}` }}</p>
        <section v-for="g in groups" :key="g.state" class="frame" :aria-labelledby="`live-${g.state}`">
          <h2 class="frame-label" :id="`live-${g.state}`">{{ g.label }}</h2>
          <p class="live-note">{{ g.note }}</p>
          <div class="live-head" aria-hidden="true"><small>Player</small><small>Started</small><small>Last seen</small></div>
          <ol class="device-scores live-games">
            <li v-for="(game, i) in g.games" :key="i">
              <span><a v-if="game.handle" :href="playerAddress(game.handle)">{{ game.handle }}</a><template v-else>Anonymous</template></span>
              <span><span class="visually-hidden">Started </span>{{ started(game, found) }}</span>
              <small><span class="visually-hidden">Last seen </span>{{ lastSeen(game, found) }}</small>
            </li>
          </ol>
        </section>
        <p v-if="unlisted > 0" class="live-note">{{ `And ${unlisted.toLocaleString()} more, played longer ago.` }}</p>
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
.live-games li, .live-head { display: grid; grid-template-columns: minmax(0, 1fr) 9em 10em; gap: 8px; }
.live-head { color: var(--muted); font-size: 12px; }
.live-games small, .live-head small:last-child { text-align: right; }
@media (max-width: 480px) {
  .live-games li, .live-head { grid-template-columns: minmax(0, 1fr) 8em; row-gap: 0; }
  .live-games small { grid-column: 1 / -1; text-align: left; }
  .live-head small:last-child { display: none; }
}
</style>
