<!-- A player's public record: what they've scored, how they've got on, and what they've earned. -->
<script setup lang="ts">
import { computed } from "vue";
import { scoresAddress } from "../../port/modes";
import type { PlayerRecord } from "../server/public-data";
import { usePlayer } from "./queries";
import { useSlow } from "./slow";
import { shareAddress } from "../share";
import ProgressChart from "./ProgressChart.vue";
import ScoreTable from "./ScoreTable.vue";
import { useTitle } from "../../ui/page-title";
import { day } from "./profile-dates";

const props = defineProps<{ handle: string; yourHandle: string | null }>();

const { data, error, isLoading } = usePlayer(() => props.handle);
const record = computed((): PlayerRecord | null | "failed" | undefined => (data.value !== undefined ? data.value : error.value ? "failed" : undefined));
const slow = useSlow(() => record.value === undefined && isLoading.value);
const found = computed(() => (record.value && record.value !== "failed" ? record.value : null));
// as the player chose it, whatever case the address has
useTitle(() => `${found.value ? found.value.handle : props.handle} · nethack.app · Online`);
const mine = computed(() => found.value !== null && props.yourHandle !== null && props.yourHandle.toLowerCase() === found.value.handle.toLowerCase());
/** What a player has earned, each group in the order they first earned something in it. */
const earnedGroups = computed(() => {
  const groups = new Map<string, PlayerRecord["achievements"]>();
  for (const a of found.value?.achievements ?? []) groups.set(a.group, [...(groups.get(a.group) ?? []), a]);
  return [...groups];
});
</script>

<template>
  <main v-if="record === undefined" class="page-main">
    <section v-if="slow" class="frame" aria-labelledby="player-loading">
      <h1 class="frame-label" id="player-loading">{{ handle }}</h1>
      <p class="empty" role="status">Loading…</p>
    </section>
  </main>
  <main v-else-if="!found" class="page-main">
    <section class="frame" aria-labelledby="player-missing">
      <h1 class="frame-label" id="player-missing">{{ handle }}</h1>
      <p class="empty" :role="record === 'failed' ? 'alert' : undefined">{{ record === "failed" ? "Can't reach the server right now. Try again in a moment." : "There's no player by that name." }}</p>
      <p><a :href="scoresAddress()">All High Scores</a></p>
    </section>
  </main>
  <main v-else class="page-main">
    <div class="page-head">
      <h1>
        {{ found.handle }}<small v-if="mine"> (you)</small><small v-if="found.since !== undefined"> Playing since {{ day(found.since) }}</small>
      </h1>
      <a :href="scoresAddress()">All High Scores</a>
    </div>
    <section class="frame" aria-labelledby="record-label">
      <h2 class="frame-label" id="record-label">Record</h2>
      <dl class="summary">
        <div>
          <dt>Games scored</dt>
          <dd>{{ found.games.toLocaleString() }}</dd>
        </div>
        <div>
          <dt>Ascensions</dt>
          <dd>{{ found.ascensions.toLocaleString() }}</dd>
        </div>
        <div>
          <dt>Best</dt>
          <dd>{{ found.top[0]?.result.points?.toLocaleString() ?? "–" }}</dd>
        </div>
        <div>
          <dt>Achievements</dt>
          <dd>{{ found.achievements.length.toLocaleString() }}</dd>
        </div>
      </dl>
    </section>
    <section v-if="found.progress.length > 1" class="frame" aria-labelledby="progress-label">
      <h2 class="frame-label" id="progress-label">Progress</h2>
      <ProgressChart :record="found" />
    </section>
    <section class="frame" aria-labelledby="top-label">
      <h2 class="frame-label" id="top-label">
        Top games <small v-if="found.games > found.top.length">{{ `${found.top.length} of ${found.games.toLocaleString()}` }}</small>
      </h2>
      <ScoreTable v-if="found.top.length" :rows="found.top.map((g) => ({ ...g, handle: found!.handle }))" :player="false" :your-handle="null" />
      <p v-else class="empty">No scored games yet.</p>
    </section>
    <section v-if="found.achievements.length" class="frame" aria-labelledby="earned-label">
      <h2 class="frame-label" id="earned-label">Achievements</h2>
      <div v-for="[group, items] in earnedGroups" :key="group" class="ach-group">
        <h3>{{ group }}</h3>
        <ul class="achievements">
          <li v-for="a in items" :key="a.id" class="earned">
            <strong>{{ a.name }}</strong>
            <span>{{ a.description }}</span>
            <small>{{ day(a.at) }}, in <a :href="shareAddress('', a.game)">this game</a></small>
          </li>
        </ul>
      </div>
    </section>
  </main>
</template>

<style scoped>
.empty + p {
  margin-top: 8px;
}
.ach-group h3 {
  margin: 4px 0 8px;
  color: var(--muted);
  font: 600 12px var(--type);
}
.ach-group + .ach-group {
  margin-top: 14px;
}
</style>
