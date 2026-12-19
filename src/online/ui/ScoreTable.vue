<!--
  Games as the core's own high score list shows them, No and Points first, then who played and how it ended. `player`
  adds a column for the handle, and marks the viewer's own games by theirs. `at`, the server's time, leaves out No, and says
  how long ago each ended by it.
-->
<script setup lang="ts">
import { computed } from "vue";
import { ago } from "../live";
import { ascended } from "../results";
import type { BoardEntry } from "../server/public-data";
import { shareAddress } from "../share";
import { playerAddress } from "../../port/modes";

const props = defineProps<{ rows: BoardEntry[]; player: boolean; yourHandle: string | null; at?: number }>();

// in UTC, as the boards' days are, so a game on today's board ended today
const endedOn = (at: number) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });

const lines = computed(() =>
  props.rows.map((row, i) => {
    const { result } = row;
    const character = [result.role, result.race].filter(Boolean).join("-");
    const turns = result.turns?.toLocaleString();
    const ended = row.endedAt === undefined ? "" : props.at !== undefined ? ago(Math.max(0, props.at - row.endedAt)) : endedOn(row.endedAt);
    const mine = props.player && props.yourHandle !== null && row.handle === props.yourHandle;
    return {
      row,
      key: row.game ?? i,
      rank: i + 1,
      points: result.points?.toLocaleString() ?? "–",
      character,
      turns,
      ended,
      mine,
      ending: result.death ?? "ended",
      // what a phone has no columns for, under the player or how it ended
      folded: [character, turns && `turn ${turns}`, ended].filter(Boolean).join(", "),
      class: [ascended(result) && "won", mine && "yours"].filter(Boolean).join(" ") || undefined,
    };
  }),
);
</script>

<template>
  <div class="table-wrap">
    <table class="scores">
      <thead>
        <tr>
          <th v-if="at === undefined" class="num">No</th>
          <th class="num">Points</th>
          <th v-if="player">Name</th>
          <th class="character">Character</th>
          <th>How it ended</th>
          <th class="num turns-col">Turns</th>
          <th class="when-col">{{ at !== undefined ? "Ended" : "Ended, UTC" }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="l in lines" :key="l.key" :class="l.class">
          <td v-if="at === undefined" class="num rank">{{ l.rank }}</td>
          <td class="num points">{{ l.points }}</td>
          <td v-if="player" class="who"><a v-if="l.row.handle" :href="playerAddress(l.row.handle)">{{ l.row.handle }}</a><span v-else class="anon">Anonymous</span><span v-if="l.mine" class="you"> (you)</span><span class="sub">{{ l.folded }}</span></td>
          <td class="character">{{ l.character }}</td>
          <td><a v-if="l.row.game" class="ended" :href="shareAddress('', l.row.game)">{{ l.ending }}</a><span v-else class="ended">{{ l.ending }}</span><span v-if="!player" class="sub">{{ l.folded }}</span></td>
          <td class="num turns-col">{{ l.turns }}</td>
          <td class="when when-col">{{ l.ended }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.table-wrap { overflow-x: auto; margin-top: 6px; }
</style>
