<!-- Everyone's best online games, of all time, this month or today, as the server's replay scored them. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { type Period, PERIODS, periodStart } from "../../port/high-scores";
import { scoresAddress } from "../../port/modes";
import { type BoardEntry, loadBoard } from "../server/public-data";
import ScoreTable from "./ScoreTable.vue";

const TABS: Record<Period, string> = { all: "All Time", month: "This Month", today: "Today" };

const EMPTY: Record<Period, string> = {
  all: "No one is on the high scores yet. You hear the footsteps of a guard on patrol.",
  month: "No one has finished a game this month yet.",
  today: "No one has finished a game today yet.",
};

const props = defineProps<{ period: Period; yourHandle: string | null }>();

const boards = ref<Partial<Record<Period, BoardEntry[] | "failed">>>({});
watch(
  () => props.period,
  (period) => {
    if (Array.isArray(boards.value[period])) return;
    loadBoard(period).then(
      (entries) => (boards.value = { ...boards.value, [period]: entries }),
      (e) => {
        console.warn("couldn't load the high scores", e);
        boards.value = { ...boards.value, [period]: "failed" };
      },
    );
  },
  { immediate: true },
);
const board = computed(() => boards.value[props.period]);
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
    </section>
  </main>
</template>
