<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import { quietBadges, STAT_TIPS, STAT_WIKI, type StatName, statusBadges } from "../port/badges";
import { meterLevel } from "../port/meter";
import { dungeonHint } from "../port/hints";
import { heroText, levelText } from "../port/status-header";
import type { StatusValue } from "../protocol";
import { nhColor } from "./colors";
import Described from "./Described.vue";
import HintMarker from "./HintMarker.vue";
import TipPopover from "./TipPopover.vue";
import { useToggletip } from "./tooltip";

const props = defineProps<{ fields: Record<string, StatusValue> }>();

// the gold field is "<encoded gold glyph>:<amount>"; the glyph is "\G" plus 8 hex digits
const clean = (text: string | undefined) => (text ?? "").replace(/\\G[0-9a-fA-F]{8}:?/g, "").trim();
const value = (name: string) => clean(props.fields[name]?.text);

const toggletip = useToggletip();
const { open: tipOpen } = toggletip;
// what was clicked may have changed or gone
watch(() => props.fields, toggletip.sync, { flush: "post" });

const meter = (label: string, cur: string, max: string, kind: string, tip: string, wiki: string | undefined) => {
  const c = Number(value(cur));
  const m = Number(value(max));
  return { label, cur: value(cur), max: value(max), kind, tip, on: toggletip.on(tip, wiki), level: meterLevel(c, m), pct: m > 0 ? Math.max(0, Math.min(100, (c / m) * 100)) : 0 };
};

const stat = (label: string, name: StatName) => {
  const change = props.fields[name]?.change;
  return { label, name, on: toggletip.on(STAT_TIPS[name], STAT_WIKI[name]), color: nhColor(props.fields[name]?.color ?? 8), value: value(name), change, tip: STAT_TIPS[name] };
};

const badges = computed(() => {
  const { fields } = props;
  if (!fields.BL_TITLE) return null;
  const conditions = (fields.BL_CONDITION?.text ?? "").split(" ").filter(Boolean);
  return statusBadges(conditions, value("BL_HUNGER"), value("BL_CAP"));
});
const quieted = shallowRef<Set<string> | null>(null);
watch(
  badges,
  (now) => {
    quieted.value = now
      ? quietBadges(
          quieted.value,
          now.map((b) => b.label),
        )
      : null;
  },
  { immediate: true },
);
const shown = computed(() => {
  const { fields } = props;
  if (!badges.value || !quieted.value) return null;
  const quiet = quieted.value;
  const stats = [
    stat("St", "BL_STR"),
    stat("Dx", "BL_DX"),
    stat("Co", "BL_CO"),
    stat("In", "BL_IN"),
    stat("Wi", "BL_WI"),
    stat("Ch", "BL_CH"),
    stat("AC", "BL_AC"),
    stat(fields.BL_HD?.text ? "HD" : "XL", fields.BL_HD?.text ? "BL_HD" : "BL_XP"),
    stat("$", "BL_GOLD"),
    ...(value("BL_EXP") ? [stat("Exp", "BL_EXP")] : []),
    // in the last two cells, as it grows longest
    ...(fields.BL_SCORE?.text ? [stat("Score", "BL_SCORE")] : []),
  ];
  // on the level line, as it keeps growing
  const counters = fields.BL_TIME?.text ? [stat("T", "BL_TIME")] : [];
  return {
    title: value("BL_TITLE"),
    hero: heroText(value("BL_ALIGN"), value("hero_kind")),
    level: levelText(value("BL_LEVELDESC"), value("dungeon_name"), Number(value("dungeon_level"))),
    hint: dungeonHint(value("dungeon_name"), Number(value("dungeon_level"))),
    meters: [meter("HP", "BL_HP", "BL_HPMAX", "hp", STAT_TIPS.BL_HP, STAT_WIKI.BL_HP), meter("Pw", "BL_ENE", "BL_ENEMAX", "pw", STAT_TIPS.BL_ENE, STAT_WIKI.BL_ENE)],
    stats,
    counters,
    badges: badges.value.map((b) => ({ ...b, quiet: quiet.has(b.label), on: toggletip.on(b.tip, b.wiki) })),
  };
});
</script>

<template>
  <div v-if="!shown" class="stats" />
  <div v-else class="stats">
    <div class="stats-head"><span class="stats-title">{{ shown.title }}</span><span class="stats-hero" :title="shown.hero">{{ shown.hero }}</span></div>
    <div class="stats-sub stats-level">
      <span>{{ shown.level }}</span><HintMarker :id="shown.hint" />
      <span v-if="shown.counters.length" class="counters">
        <span v-for="s in shown.counters" :key="s.name" class="stat" v-bind="s.on">
          <span class="stat-label">{{ s.label }}</span><span class="stat-value" :style="{ color: s.color }">{{ s.value }}</span><Described :tip="s.tip" />
        </span>
      </span>
    </div>
    <div v-for="m in shown.meters" :key="m.kind" :class="`meter ${m.kind} ${m.level}`" v-bind="m.on">
      <span class="meter-label">{{ m.label }}</span>
      <div class="meter-bar">
        <div class="meter-fill" :style="{ width: `${m.pct}%` }" />
        <span class="meter-text">{{ m.cur }}({{ m.max }})</span>
      </div>
      <Described :tip="m.tip" />
    </div>
    <div class="stat-grid">
      <div v-for="s in shown.stats" :key="s.name" :class="['stat', { wide: s.name === 'BL_SCORE' }]" v-bind="s.on">
        <span class="stat-label">{{ s.label }}</span>
        <span class="stat-value" :style="{ color: s.color }">{{ s.value }}<span
            v-if="s.change"
            :class="`stat-change ${s.change.improved ? 'better' : 'worse'}`"
            role="img"
            :aria-label="`${s.change.direction > 0 ? 'up' : 'down'}, ${s.change.improved ? 'better' : 'worse'}`"
            >{{ s.change.direction > 0 ? "↑" : "↓" }}</span
          ></span>
        <Described :tip="s.tip" />
      </div>
    </div>
    <div v-if="shown.badges.length" class="badges">
      <span v-for="b in shown.badges" :key="b.label" :class="`badge ${b.severity}${b.quiet ? ' quiet' : ''}`" v-bind="b.on">{{ b.label }}<Described :tip="b.tip" /></span>
    </div>
    <TipPopover v-if="tipOpen" :open="tipOpen" @dismiss="toggletip.dismiss" @close="toggletip.close" />
  </div>
</template>

<style scoped>
/* the role gives way before the name */
.stats-head { display: flex; align-items: baseline; gap: 8px; white-space: nowrap; }
.stats-title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; flex-shrink: 1; }
.stats-hero { color: var(--muted); font-size: calc(12px * var(--text-scale)); overflow: hidden; text-overflow: ellipsis; flex-shrink: 1000; min-width: 0; }
.stats-sub { color: var(--muted); font-size: calc(12px * var(--text-scale)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.stats-sub + .meter { margin-top: 6px; }
/* the level line clips its text, not the hint beside it */
.stats-level { display: flex; align-items: center; overflow: visible; }
.stats-level > span:first-child { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.counters { display: flex; gap: 10px; flex: none; margin-left: auto; padding-left: 10px; }
.meter { display: flex; align-items: center; gap: 6px; margin: 3px 0; }
.meter-label { width: calc(20px * var(--text-scale)); color: var(--muted); font-size: calc(11px * var(--text-scale)); }
.meter-text { position: absolute; inset: 0; font: calc(11px * var(--text-scale))/calc(14px * var(--text-scale)) var(--mono); padding-left: 4px; }
.stat-grid { display: grid; grid-template-columns: repeat(6, auto); gap: 0 8px; margin-top: 6px; font-size: calc(12px * var(--text-scale)); }
.stat-label { color: var(--muted); }
.stat.wide { grid-column: span 2; }
.stat-value { font-family: var(--mono); position: relative; }
/* in the gap after the value, so the grid's columns don't shift */
.stat-change { position: absolute; left: 100%; margin-left: 1px; font-weight: 700; }
</style>
