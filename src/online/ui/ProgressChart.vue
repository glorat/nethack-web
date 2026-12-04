<!-- Points for each scored game by when it ended, on a log scale, with the best so far as a step line. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { ascended } from "../results";
import type { PlayerRecord } from "../server/public-data";
import { day } from "./profile-dates";

const H = 240;
const PAD = { left: 48, right: 12, top: 12, bottom: 28 };
const compact = (n: number) => n.toLocaleString(undefined, { notation: "compact" });

const props = defineProps<{ record: PlayerRecord }>();

// drawn at the frame's own width, so its text stays the page's size on a phone too
const box = ref<HTMLDivElement | null>(null);
const W = ref(1040);
let seen: ResizeObserver | undefined;
onMounted(() => {
  const el = box.value;
  if (!el) return;
  seen = new ResizeObserver(() => (W.value = Math.max(280, Math.round(el.clientWidth))));
  seen.observe(el);
});
onBeforeUnmount(() => seen?.disconnect());

const chart = computed(() => {
  const { record } = props;
  const w = W.value;
  const games = record.progress
    .filter(([at, points]) => Number.isFinite(at) && Number.isFinite(points))
    .map(([at, points]) => ({ at, points: Math.max(points, 1) }))
    .sort((a, b) => a.at - b.at);
  if (games.length < 2) return null;
  const won = new Set(record.top.filter((g) => ascended(g.result) && g.endedAt !== undefined).map((g) => g.endedAt));
  const first = games[0].at;
  const last = Math.max(games[games.length - 1].at, first + 86_400_000);
  const low = Math.floor(Math.log10(Math.min(...games.map((g) => g.points))));
  const high = Math.max(low + 1, Math.ceil(Math.log10(Math.max(...games.map((g) => g.points)))));
  const x = (at: number) => PAD.left + ((at - first) / (last - first)) * (w - PAD.left - PAD.right);
  const y = (points: number) => PAD.top + (1 - (Math.log10(points) - low) / (high - low)) * (H - PAD.top - PAD.bottom);
  const ticks = Array.from({ length: high - low + 1 }, (_, i) => 10 ** (low + i));
  const labels = Math.max(2, Math.min(6, Math.floor(w / 150)));
  const dayOf = (d: number) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  // a day named once, at the first label that falls on it
  const dates = Array.from({ length: labels }, (_, i) => first + ((last - first) * i) / (labels - 1)).filter((d, i, all) => i === 0 || dayOf(d) !== dayOf(all[i - 1]));
  let best = 0;
  let path = "";
  for (const g of games) {
    if (g.points <= best) continue;
    path += path ? `H${x(g.at).toFixed(1)}V${y(g.points).toFixed(1)}` : `M${x(g.at).toFixed(1)} ${y(g.points).toFixed(1)}`;
    best = g.points;
  }
  path += `H${x(last).toFixed(1)}`;
  return {
    w,
    label: `Points for each of ${record.handle}'s ${games.length.toLocaleString()} scored games from ${day(first)} to ${day(games[games.length - 1].at)}, on a log scale, best ${best.toLocaleString()}.`,
    ticks: ticks.map((t) => ({ t, y: y(t), text: compact(t) })),
    dates: dates.map((d, i) => ({ d, x: x(d), text: dayOf(d), anchor: i === 0 ? "start" : i === dates.length - 1 ? "end" : "middle" })),
    path,
    // ascensions last, so no other game's dot covers one
    dots: [...games.filter((g) => !won.has(g.at)), ...games.filter((g) => won.has(g.at))].map((g) => ({ won: won.has(g.at), cx: x(g.at).toFixed(1), cy: y(g.points).toFixed(1) })),
  };
});
</script>

<template>
  <div v-if="chart" ref="box">
    <svg class="chart" :viewBox="`0 0 ${chart.w} ${H}`" role="img" :aria-label="chart.label">
      <g v-for="t in chart.ticks" :key="t.t">
        <line class="grid" :x1="PAD.left" :x2="chart.w - PAD.right" :y1="t.y" :y2="t.y" />
        <text class="axis" :x="PAD.left - 8" :y="t.y + 4" text-anchor="end">{{ t.text }}</text>
      </g>
      <text v-for="d in chart.dates" :key="d.d" class="axis" :x="d.x" :y="H - 8" :text-anchor="d.anchor">{{ d.text }}</text>
      <path class="best" :d="chart.path" />
      <circle v-for="(g, i) in chart.dots" :key="i" :class="g.won ? 'dot won' : 'dot'" :cx="g.cx" :cy="g.cy" :r="g.won ? 6 : 3.5" />
    </svg>
    <ul class="legend" aria-hidden="true">
      <li><i class="k-dot" />A game</li>
      <li><i class="k-won" />Ascended</li>
      <li><i class="k-best" />Best so far</li>
    </ul>
  </div>
</template>

<style scoped>
/* each scored game a dot, the best so far a step line */
.chart {
  display: block;
  width: 100%;
  height: auto;
  margin-top: 6px;
}
.chart .axis {
  fill: var(--muted);
  font: 11px var(--type);
}
.legend i {
  display: inline-block;
  width: 9px;
  height: 9px;
  margin-right: 6px;
  vertical-align: 1px;
}
.legend .k-dot {
  border-radius: 50%;
  background: color-mix(in srgb, var(--text) 55%, transparent);
}
.legend .k-won {
  border-radius: 50%;
  background: var(--hp);
}
.legend .k-best {
  height: 2px;
  width: 14px;
  vertical-align: 4px;
  background: var(--mode);
}
</style>
