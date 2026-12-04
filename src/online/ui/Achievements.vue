<!-- The player's achievements from online games, shown once they've earned one: the latest, with the rest a click away. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import { earned, latest } from "../achievements";
import { useAchievements } from "./queries";
import AchievementRow from "./AchievementRow.vue";
import AllAchievements from "./AllAchievements.vue";

const LATEST = 4;

// offline play has to work without the server, so a failure says nothing
const { data } = useAchievements();
const list = computed(() => data.value ?? null);
const all = ref(false);
const opener = ref<HTMLButtonElement | null>(null);
const count = computed(() => (list.value ? earned(list.value).length : 0));
const close = () => {
  all.value = false;
  setTimeout(() => opener.value?.focus());
};
</script>

<template>
  <section v-if="list && count" class="frame landing-device" aria-labelledby="achievements">
    <h2 class="frame-label" id="achievements">
      Your achievements <small>{{ `${count} of ${list.length} earned` }}</small>
    </h2>
    <progress class="achievement-progress" :max="list.length" :value="count" aria-hidden="true" />
    <ul class="achievements">
      <AchievementRow v-for="a in latest(list, LATEST)" :key="a.id" :a="a" />
    </ul>
    <button ref="opener" type="button" class="link-button" @click="all = true">See All Achievements</button>
    <AllAchievements v-if="all" :list="list" @close="close" />
  </section>
</template>

<style scoped>
.achievement-progress {
  display: block;
  width: 100%;
  height: 6px;
  margin: 0 0 12px;
  accent-color: var(--hp);
}
.link-button {
  margin-top: 12px;
  padding: 0;
  background: none;
  border: none;
  color: var(--link);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
</style>
