<!-- Where an online game starts: the player's games still in flight, or a new one. -->
<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { chosenRuleset, rulesetLabel, rulesetsShown } from "../../port/ruleset-choice";
import { listOnlineGames, loadProfile } from "../server/api";
import { downloadingText, pressFailure, useWhenReady } from "../../ui/cores";
import VersionPicker from "../../ui/landing/VersionPicker.vue";
import { type GameSummary, onlineAddress } from "../session";

const props = defineProps<{ name: string }>();
const emit = defineEmits<{ back: []; signIn: [] }>();

const playedOn = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const base = import.meta.env.BASE_URL;

const games = ref<GameSummary[] | null>(null);
const failed = ref(false);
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
const { pressed, whenReady } = useWhenReady<"start">();
const start = () => {
  const ruleset = chosenRuleset();
  whenReady("start", ruleset, () => location.assign(onlineAddress(props.name, { ruleset })));
};
const on = (g: GameSummary) => (rulesetsShown ? `, ${rulesetLabel(g.ruleset)}` : "");
</script>

<template>
  <div v-if="failed" ref="panel" class="online-choice" tabindex="-1">
    <p role="alert">Can't reach the server. Online games need a connection, but offline play still works with the versions already on this device.</p>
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
          <a :href="onlineAddress(g.name, g)"><strong>{{ g.name }}</strong><small>Last played {{ playedOn(g.lastPlayedAt) }}{{ on(g) }}</small></a>
        </li>
      </ul>
    </template>
    <h2>New game</h2>
    <p class="start-sub online-notice">
      Online games are public, with every move and when it was played, under your handle or as "Anonymous". Playing online means you agree to the <a :href="`${base}terms/`">Terms of Use</a> and
      <a :href="`${base}privacy/`">Privacy Policy</a>.
    </p>
    <VersionPicker />
    <button type="button" class="primary" @click="start">{{ downloadingText(pressed, "start") ?? `Start New Game as ${name}` }}</button>
    <p v-if="pressFailure(pressed)" role="alert">{{ pressFailure(pressed) }}</p>
    <button type="button" @click="emit('back')">Back</button>
    <!-- below the buttons, as it arrives late and mustn't move them -->
    <p v-if="signedIn === false" class="start-sub"><button type="button" class="link-button" @click="emit('signIn')">Sign in</button> to play your games on any computer, under your name on the high scores.</p>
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
.link-button { padding: 0; background: none; border: none; color: var(--link); font: inherit; text-decoration: underline; cursor: pointer; }
</style>
