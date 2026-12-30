<!-- The NetHacks this browser keeps for playing without a connection, each to download if it isn't kept yet. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import { cores } from "../../kept-cores";
import { OFFERED_RULESETS } from "../../port/offered-rulesets";
import { rulesetLabel, rulesetsShown } from "../../port/ruleset-choice";
import type { Ruleset } from "../../port/rulesets";

// with one ruleset offered, none is ever named to the player
const label = (r: Ruleset) => (rulesetsShown ? rulesetLabel(r) : "NetHack");

// read again on a return to the page, as another tab may have kept a core since
const look = () => OFFERED_RULESETS.forEach((r) => void cores[r].look());
const visible = () => document.visibilityState === "visible" && look();
onMounted(() => {
  look();
  document.addEventListener("visibilitychange", visible);
});
onBeforeUnmount(() => document.removeEventListener("visibilitychange", visible));
</script>

<template>
  <div class="offline-cores">
    <p>{{ rulesetsShown ? "Downloaded versions play without a connection." : "Once downloaded, NetHack plays without a connection." }}</p>
    <ul>
      <li v-for="r in OFFERED_RULESETS" :key="r">
        <span>{{ label(r) }}</span>
        <template v-if="cores[r].state === 'kept'"><span class="landing-ready">✓ Downloaded</span></template>
        <template v-else-if="cores[r].state === 'downloading'"><span>Downloading…</span></template>
        <template v-else-if="cores[r].state !== 'unknown'">
          <span v-if="cores[r].state === 'failed'">Couldn't download.</span>
          <span v-else-if="cores[r].state === 'unkept'">This browser won't keep it, so it plays only while connected.</span>
          <button type="button" :aria-label="`${cores[r].state === 'absent' ? 'Download' : 'Try Again'}: ${label(r)}`" @click="void cores[r].fetch()">
            {{ cores[r].state === "absent" ? "Download" : "Try Again" }}
          </button>
        </template>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.offline-cores { color: var(--muted); font-size: 12.5px; }
.offline-cores p { margin: 0 0 4px; }
.offline-cores ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
.offline-cores li { display: flex; align-items: baseline; gap: 10px; }
.offline-cores button { font-size: 12.5px; }
</style>
