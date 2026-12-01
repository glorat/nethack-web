<!-- The player's achievements from online games, shown once they've earned one: the latest, with the rest a click away. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { type Achievement, earned, latest } from "../achievements";
import { loadAchievements } from "../server/api";
import AchievementRow from "./AchievementRow.vue";
import AllAchievements from "./AllAchievements.vue";

const LATEST = 4;

const props = defineProps<{ reload: number }>();

const list = ref<Achievement[] | null>(null);
const all = ref(false);
const opener = ref<HTMLButtonElement | null>(null);
watch(
  () => props.reload,
  () =>
    loadAchievements().then(
      (found) => (list.value = found),
      // offline play has to work without the server, so this says nothing
      (e) => console.warn("couldn't load achievements", e),
    ),
  { immediate: true },
);
const count = computed(() => (list.value ? earned(list.value).length : 0));
const close = () => {
  all.value = false;
  setTimeout(() => opener.value?.focus());
};
</script>

<template>
  <section v-if="list && count" class="frame landing-device" aria-labelledby="achievements">
    <h2 class="frame-label" id="achievements">Your achievements <small>{{ `${count} of ${list.length} earned` }}</small></h2>
    <progress class="achievement-progress" :max="list.length" :value="count" aria-hidden="true" />
    <ul class="achievements">
      <AchievementRow v-for="a in latest(list, LATEST)" :key="a.id" :a="a" />
    </ul>
    <button ref="opener" type="button" class="link-button" @click="all = true">See All Achievements</button>
    <AllAchievements v-if="all" :list="list" @close="close" />
  </section>
</template>
