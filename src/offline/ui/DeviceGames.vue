<!-- What this browser remembers of finished games. Offline games only, as online ones are the server's. -->
<script setup lang="ts">
import { watchAddress } from "../../port/modes";
import { chosenRuleset } from "../../port/ruleset-choice";
import Grave from "../../ui/landing/Grave.vue";
import { lastGame } from "../last-game";
import { ascended, lastEnding, savedScores, scoreDate } from "../scores";

// those of the NetHack a new game would be played on
const scores = savedScores(chosenRuleset()).slice(0, 5);
const last = lastEnding(chosenRuleset());
const replayable = lastGame() !== null;
</script>

<template>
  <section v-if="scores.length || replayable || last" class="frame landing-device" aria-labelledby="device-games">
    <h2 class="frame-label" id="device-games">{{ last ? "Your last game" : scores.length ? "Your best games on this device" : "Your last game" }}</h2>
    <Grave v-if="last" :who="last.name" :points="last.points" :death="last.death" :year="Math.floor(last.date / 10000)" />
    <template v-if="scores.length">
      <h3 v-if="last">Your best games on this device</h3>
      <ol class="device-scores">
        <li v-for="(s, i) in scores" :key="i" :class="ascended(s) ? 'ascended' : undefined">
          <strong>{{ s.points.toLocaleString() }}</strong>
          <span>{{ s.name }} ({{ s.role }}-{{ s.race }}): <span class="death">{{ s.death }}</span></span>
          <small>{{ scoreDate(s) }}</small>
        </li>
      </ol>
    </template>
    <a v-if="replayable" :href="watchAddress('offline')">Watch your last game</a>
  </section>
</template>
