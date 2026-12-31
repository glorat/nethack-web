<!-- Which NetHack a new game is played on, kept as this device's choice; shown only while there's more than one. -->
<script setup lang="ts">
import { OFFERED_RULESETS } from "../../port/offered-rulesets";
import { isOffered, rulesetLabel, rulesetsShown } from "../../port/ruleset-choice";
import { choose, chosen } from "../cores";

const picked = (e: Event) => {
  const ruleset = (e.target as HTMLSelectElement).value;
  if (isOffered(ruleset)) choose(ruleset);
};
</script>

<template>
  <label v-if="rulesetsShown" class="start-version">
    Version
    <select :value="chosen" @change="picked">
      <option v-for="r in OFFERED_RULESETS" :key="r" :value="r">{{ rulesetLabel(r) }}</option>
    </select>
  </label>
</template>
