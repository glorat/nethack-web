<!-- Where an online game starts: the player's games still in flight, or a new one. -->
<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { listOnlineGames, loadProfile } from "../server/api";
import { type GameSummary, onlineAddress } from "../session";
import { zoneChoices, zoneLabel } from "../zones";

const props = defineProps<{ name: string }>();
const emit = defineEmits<{ back: [] }>();

const browserZone = () => -new Date().getTimezoneOffset() * 60;
const playedOn = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const base = import.meta.env.BASE_URL;

const games = ref<GameSummary[] | null>(null);
const failed = ref(false);
const zone = ref(browserZone());
const load = () => {
  failed.value = false;
  games.value = null;
  listOnlineGames().then(
    (found) => (games.value = found),
    (e) => {
      console.warn("couldn't list online games", e);
      failed.value = true;
    },
  );
};
load();
const signedIn = ref<boolean | null>(null);
loadProfile().then(
  (p) => (signedIn.value = p.signedIn),
  (e) => console.warn("couldn't read the profile", e),
);
const panel = ref<HTMLDivElement | null>(null);
// the button that opened this has gone, and focus with it
const focus = () => panel.value?.focus();
onMounted(focus);
watch([games, failed], focus, { flush: "post" });
const start = () => location.assign(onlineAddress(props.name, { utcOffset: zone.value }));
</script>

<template>
  <div v-if="failed" ref="panel" class="online-choice" tabindex="-1">
    <p role="alert">Can't reach the server. Online games need a connection, but offline play still works.</p>
    <button type="button" class="primary" @click="load">Try Again</button>
    <button type="button" @click="emit('back')">Back</button>
  </div>
  <div v-else-if="!games" ref="panel" class="online-choice" tabindex="-1">
    <p role="status">Connecting…</p>
    <button type="button" @click="emit('back')">Back</button>
  </div>
  <div v-else ref="panel" class="online-choice" tabindex="-1">
    <template v-if="games.length">
      <h2>Your games in progress</h2>
      <ul class="online-games">
        <li v-for="g in games" :key="g.game">
          <a :href="onlineAddress(g.name, { game: g.game })"><strong>{{ g.name }}</strong><small>Last played {{ playedOn(g.lastPlayedAt) }}</small></a>
        </li>
      </ul>
    </template>
    <h2>New game</h2>
    <label for="zone">Time zone</label>
    <select id="zone" v-model.number="zone">
      <option v-for="z in zoneChoices(browserZone())" :key="z" :value="z">{{ zoneLabel(z) }}</option>
    </select>
    <p class="start-sub">Sets the date and hour in your game, which the moon and some monsters care about. It can't change once the game has started.</p>
    <p class="start-sub">If your connection drops, you may lose your last few moves.</p>
    <p class="start-sub online-notice">
      Finished online games are public, under your handle or as "Anonymous", including every action you take in them and when they were played. By playing online you agree to the <a :href="`${base}terms/`">Terms of Use</a> and
      <a :href="`${base}privacy/`">Privacy Policy</a>.
    </p>
    <button type="button" class="primary" @click="start">Start New Game as {{ name }}</button>
    <button type="button" @click="emit('back')">Back</button>
    <!-- below the buttons, as it arrives late and mustn't move them -->
    <p v-if="signedIn === false" class="start-sub">Until you sign in, your games are kept for this browser only, and clearing this site's data loses them.</p>
  </div>
</template>

<style scoped>
.online-notice a { color: var(--link); }
.online-choice {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.online-choice h2 {
  margin: 8px 0 0;
  font-size: 1em;
}
.online-games small {
  display: block;
  opacity: 0.7;
}
.online-choice:focus {
  outline: none;
}
.online-choice select {
  padding: 6px 8px;
  font: inherit;
}
</style>
