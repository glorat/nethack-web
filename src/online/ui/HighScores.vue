<!-- Everyone's best online games, of all time, this month or today, as the server's replay scored them. -->
<script setup lang="ts">
import { computed } from "vue";
import { type Period, PERIODS, periodStart } from "../../port/high-scores";
import { firstsAddress, scoresAddress } from "../../port/modes";
import type { BoardEntry } from "../server/public-data";
import { useBoard } from "./queries";
import { useSlow } from "./slow";
import ScoreTable from "./ScoreTable.vue";

const TABS: Record<Period, string> = { all: "All Time", month: "This Month", today: "Today" };

const EMPTY: Record<Period, string> = {
  all: "No one is on the high scores yet. You hear the footsteps of a guard on patrol.",
  month: "No one has finished a game this month yet.",
  today: "No one has finished a game today yet.",
};

const props = defineProps<{ period: Period; yourHandle: string | null }>();

const { data, error, isLoading } = useBoard(() => props.period);
const board = computed((): BoardEntry[] | "failed" | undefined => data.value ?? (error.value ? "failed" : undefined));
const slow = useSlow(() => board.value === undefined && isLoading.value);
const heading = computed(() => {
  const { period } = props;
  const now = new Date();
  const start = periodStart(period, now);
  const label = period === "all" ? "All time" : period === "today" ? "Today" : now.toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
  const since =
    start &&
    (period === "today"
      ? `Games that ended since midnight UTC, which was ${start.toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} your time.`
      : `Games that ended since ${start.toLocaleDateString(undefined, { day: "numeric", month: "long", timeZone: "UTC" })}, midnight UTC.`);
  return { label, since };
});
</script>

<template>
  <main class="page-main">
    <div class="page-head">
      <h1>High Scores</h1>
      <nav aria-label="Period">
        <ul class="periods">
          <li v-for="p in PERIODS" :key="p">
            <a :href="p === 'all' ? scoresAddress() : `${scoresAddress()}?when=${p}`" :aria-current="p === period ? 'page' : undefined">{{ TABS[p] }}</a>
          </li>
        </ul>
      </nav>
    </div>
    <section class="frame" aria-labelledby="board-label">
      <h2 class="frame-label" id="board-label">{{ heading.label }}</h2>
      <p v-if="heading.since" class="period-note">{{ heading.since }}</p>
      <template v-if="board !== undefined">
        <p v-if="board === 'failed'" class="empty" role="alert">Can't reach the server right now. Try again in a moment.</p>
        <ScoreTable v-else-if="board.length" :rows="board" player :your-handle="yourHandle" />
        <p v-else class="empty">{{ EMPTY[period] }}</p>
      </template>
      <p v-else-if="slow" class="empty" role="status">Loading…</p>
    </section>
    <p class="see-also"><a :href="firstsAddress()">Firsts</a>: who earned each achievement first</p>
  </main>
</template>

<style scoped>
.period-note {
  margin: 0 0 4px;
  color: var(--muted);
  font-size: 12.5px;
}
.period-note + p {
  margin-top: 8px;
}
.see-also {
  margin: 14px 0 0;
  color: var(--muted);
  font-size: 12.5px;
}
</style>
