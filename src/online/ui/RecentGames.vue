<!-- The online games finished most recently, on the home: the newest few, and the way to the rest. -->
<script setup lang="ts">
import { computed } from "vue";
import { ago } from "../live";
import { afterPlayer, ascended } from "../results";
import type { BoardEntry } from "../server/public-data";
import { shareAddress } from "../share";
import { playerAddress, recentAddress } from "../../port/modes";
import { useRecent } from "./queries";

const SHOWN = 5;

const props = defineProps<{ yourHandle: string | null }>();

const { data } = useRecent();
const lines = computed(() => {
  if (!data.value) return [];
  const { at, entries } = data.value;
  return entries.slice(0, SHOWN).map((entry: BoardEntry) => {
    const yours = props.yourHandle !== null && entry.handle === props.yourHandle;
    return {
      entry,
      yours,
      after: afterPlayer(entry),
      ended: entry.endedAt === undefined ? "" : ago(Math.max(0, at - entry.endedAt)),
      class: [ascended(entry.result) && "ascended", yours && "yours"].filter(Boolean).join(" ") || undefined,
    };
  });
});
</script>

<template>
  <section v-if="lines.length" class="frame landing-device" aria-labelledby="recent-games">
    <h2 class="frame-label" id="recent-games">Recent games</h2>
    <div class="leaderboard-head recent" aria-hidden="true">
      <small>Points</small>
      <small>Name</small>
    </div>
    <ol class="device-scores leaderboard recent">
      <li v-for="(l, i) in lines" :key="l.entry.game ?? i" :class="l.class">
        <strong>{{ l.entry.result.points?.toLocaleString() ?? "–" }}</strong>
        <!-- the rest of the line opens the game -->
        <span><a v-if="l.entry.handle" :href="playerAddress(l.entry.handle)">{{ l.entry.handle }}</a><template v-else>Anonymous</template>{{ l.after.startsWith("(") ? " " : "" }}<a v-if="l.entry.game" :href="shareAddress('', l.entry.game)">{{ l.after }}</a><template v-else>{{ l.after }}</template><em v-if="l.yours"> (yours)</em></span>
        <small>{{ l.ended }}</small>
      </li>
    </ol>
    <p class="more-links"><a :href="recentAddress()">All Recent Games</a></p>
  </section>
</template>

<style scoped>
.leaderboard-head small:first-child { text-align: right; padding-right: 8px; }
</style>
