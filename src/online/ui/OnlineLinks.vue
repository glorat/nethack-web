<!-- Online's public lists, from every page: the high scores, the recent games, the games in progress and the firsts. -->
<script setup lang="ts">
import { computed } from "vue";
import { firstsAddress, type Page, playingAddress, recentAddress, scoresAddress } from "../../port/modes";
import { countsOf } from "../live";
import { useLive } from "./queries";

const props = defineProps<{ page: Page }>();

const { data: live } = useLive();
const someonePlaying = computed(() => (live.value ? countsOf(live.value).playing : 0) > 0);
const links = computed(() => [
  { page: "scores", label: "High Scores", href: scoresAddress() },
  { page: "recent", label: "Recent Games", href: recentAddress() },
  { page: "playing", label: "Playing", href: playingAddress() },
  { page: "firsts", label: "Firsts", href: firstsAddress() },
]);
</script>

<template>
  <nav class="online-links" aria-label="Online">
    <a v-for="l in links" :key="l.page" class="bar-link" :href="l.href" :aria-current="props.page === l.page ? 'page' : undefined"
      ><span v-if="l.page === 'playing' && someonePlaying" class="live-dot" aria-hidden="true">● </span>{{ l.label }}</a
    >
  </nav>
</template>

<style scoped>
.online-links { display: flex; flex-wrap: wrap; gap: 4px 18px; margin-right: auto; font-size: 14px; }
.online-links a { color: var(--text); }
.online-links a:hover { color: var(--bright); }
.online-links [aria-current="page"] { color: var(--bright); text-decoration: underline; text-decoration-color: var(--online); text-underline-offset: 6px; text-decoration-thickness: 2px; }
.live-dot { color: var(--online); }
@media (max-width: 520px) {
  .online-links { order: 3; flex-basis: 100%; }
}
</style>
