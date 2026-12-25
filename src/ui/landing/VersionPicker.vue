<!-- Which NetHack a new game is played on, kept as this device's choice; shown only while there's more than one. -->
<script setup lang="ts">
import { ref } from "vue";
import { OFFERED_RULESETS } from "../../port/offered-rulesets";
import { chooseRuleset, chosenRuleset, isOffered, rulesetLabel, rulesetsShown } from "../../port/ruleset-choice";

const version = ref(chosenRuleset());
const choose = (e: Event) => {
  const chosen = (e.target as HTMLSelectElement).value;
  if (!isOffered(chosen)) return;
  version.value = chosen;
  chooseRuleset(chosen);
};
</script>

<template>
  <label v-if="rulesetsShown" class="start-version">
    Version
    <select :value="version" @change="choose">
      <option v-for="r in OFFERED_RULESETS" :key="r" :value="r">{{ rulesetLabel(r) }}</option>
    </select>
  </label>
</template>
