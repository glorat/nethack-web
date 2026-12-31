<!-- The Play frame: who's playing, and the game to start or carry on. What each does is the mode's, from the page. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import type { GameMode } from "../../port/modes";
import { playerName } from "../../port/name";
import { PITCH } from "../../port/pitch";
import { rulesetLabel, rulesetsShown } from "../../port/ruleset-choice";
import type { Ruleset } from "../../port/rulesets";
import type { SiteUpdate } from "../../port/site-update";
import { coreFailure, coreState, downloadingText, downloadShare, type Pressed, pressFailure } from "../cores";
import { PLAY_ANYWAY_KEY, screenAdvice } from "../../port/screen-fit";
import Keyed from "./Keyed.vue";
import type { NameState } from "./name";
import SmallScreen from "./SmallScreen.vue";
import type { SiteVersion } from "./site-version";
import UpdateProgress from "./UpdateProgress.vue";
import VersionPicker from "./VersionPicker.vue";

export type StartButton = "play" | "continue";

export interface StartRefs {
  form: Ref<HTMLFormElement | null>;
  playButton: Ref<HTMLButtonElement | null>;
  continueButton: Ref<HTMLButtonElement | null>;
  settingsButton: Ref<HTMLButtonElement | null>;
}

const props = defineProps<{
  mode: GameMode;
  name: NameState;
  signedIn: boolean;
  /** The game to carry on, its character's name, and the NetHack it's played on, if known. */
  continuing: { as: string; on?: string; go: () => void } | null;
  /** The NetHack of the game the name typed already has, which Play carries on. */
  savedOn?: string | null;
  /** The player is choosing how to play, in the `choice` slot in place of the buttons. */
  choosing: boolean;
  /** Whether who's playing is known, without which there's nothing to offer yet. */
  ready: boolean;
  slowToReady: boolean;
  /** Games can't start or carry on from this page, as it's too old. */
  blocked: boolean;
  /** Whether the site is kept for offline play, or how it's getting here. */
  version: SiteVersion;
  /** The versions to have ready to play offline. */
  needed: Ruleset[];
  /** The button pressed that waits for its version. */
  pressed: Pressed<StartButton> | null;
  refs: StartRefs;
}>();
const emit = defineEmits<{
  /** Plays as the name given. */
  play: [];
  settings: [];
}>();

const online = computed(() => props.mode === "online");
const advice = useScreenAdvice();
const playAnyway = ref(localStorage.getItem(PLAY_ANYWAY_KEY) === "1");
const { remembered, changing, change, name } = props.name;
const valid = computed(() => playerName(name.value).length > 0);
const as = computed(() => (online.value ? "Online" : "Offline"));
// as the game greets the character, not the player's handle
const greeting = computed(() => (props.ready && remembered.value && !changing.value ? `Hello ${remembered.value}, welcome to NetHack!` : "Welcome to NetHack!"));
const sub = computed(() =>
  online.value ? `Finished games go on the public high scores.${props.signedIn ? "" : " Sign in, and your games follow you to any device."}` : "Your games stay in this browser, seen by no one else, and aren't backed up.",
);

// what Enter does, highlighted: a name being typed is one to play as
const continueFirst = computed(() => props.continuing !== null && !changing.value);
const submit = () => {
  // Enter with nothing focused still reaches the form while it waits
  if (!props.ready || props.blocked) return;
  if (continueFirst.value) props.continuing!.go();
  else emit("play");
};
const cores = computed(() => props.needed.map((r) => ({ ruleset: r, state: coreState(r), bytes: __CORES__[r].js.bytes + __CORES__[r].wasm.bytes })));
const offlineReady = computed(() => props.version.offlineReady && cores.value.every((c) => c.state?.stage === "kept"));
const pressedFailure = computed(() => pressFailure(props.pressed));
// where it was pressed already says so
const coreFailed = computed(() => (pressedFailure.value ? null : (cores.value.find((c) => c.state?.stage === "failed")?.ruleset ?? null)));
const coresComing = computed<SiteUpdate | null>(() => {
  if (!props.version.offlineReady || !cores.value.some((c) => c.state?.stage === "downloading")) return null;
  let done = 0;
  let total = 0;
  for (const { state, bytes } of cores.value) {
    total += bytes;
    done += state?.stage === "downloading" ? state.done : state?.stage === "kept" ? bytes : 0;
  }
  return { stage: "downloading", share: downloadShare(done, total) };
});
const playText = computed(() => downloadingText(props.pressed, "play"));
const continueText = computed(() => downloadingText(props.pressed, "continue"));
// the first visit's download; a later version's comes down unseen, as offline play already works
const firstDownload = computed(() => !online.value && !props.version.offlineReady && (props.version.update.stage === "downloading" || props.version.update.stage === "failed"));
const firstDownloadText = computed(() => (props.version.update.stage === "failed" ? "Couldn't download the game for offline play." : "Getting ready to play offline…"));
const playingOn = computed(() => (rulesetsShown && props.savedOn ? rulesetLabel(props.savedOn) : null));
const continuingOn = computed(() => (rulesetsShown && props.continuing?.on ? rulesetLabel(props.continuing.on) : null));
const playAnywayNow = () => {
  localStorage.setItem(PLAY_ANYWAY_KEY, "1");
  playAnyway.value = true;
};

/** Whether this screen is too narrow for a game, and what would fit, kept up to date as a tablet turns. */
function useScreenAdvice() {
  const read = () => screenAdvice(innerWidth, Math.max(screen.width, screen.height), matchMedia("(pointer: coarse)").matches);
  const advice = ref(read());
  const changed = () => (advice.value = read());
  onMounted(() => addEventListener("resize", changed));
  onBeforeUnmount(() => removeEventListener("resize", changed));
  return advice;
}
</script>

<template>
  <!-- eslint-disable vue/no-mutating-props -- the page hands in its element refs for this frame to fill -->
  <section class="frame start-frame" aria-labelledby="start-title">
    <div class="frame-label" aria-hidden="true">Play</div>
    <form class="start-card" :ref="(el) => (refs.form.value = el as HTMLFormElement | null)" @submit.prevent="submit">
      <h1 id="start-title">{{ greeting }}</h1>
      <p class="start-sub">{{ continuing ? "" : `${PITCH} ` }}{{ sub }}</p>
      <SmallScreen v-if="advice !== 'none' && !playAnyway && !choosing" :advice="advice" @play-anyway="playAnywayNow" />
      <slot v-else-if="choosing" name="choice" />
      <p v-else-if="!ready" class="start-loading"><span v-if="slowToReady" role="status">Loading…</span></p>
      <template v-else>
        <template v-if="changing">
          <label for="name">Who are you?</label>
          <input id="name" v-model="name" autofocus maxlength="31" />
        </template>
        <div class="start-buttons">
          <span v-if="continuing" class="start-continue">
            <button
              :type="continueFirst ? 'submit' : 'button'"
              :class="continueFirst ? 'primary' : undefined"
              :disabled="(!online && !valid) || blocked"
              :ref="(el) => (refs.continueButton.value = el as HTMLButtonElement | null)"
              @click="!continueFirst && continuing.go()"
            >
              <template v-if="continueText">{{ continueText }}</template>
              <Keyed v-else label="Continue" :hidden="` ${as} as ${continuing.as}${continuingOn ? ` (${continuingOn})` : ''}`" />
            </button>
            <!-- already in Continue's name -->
            <small v-if="continuingOn" class="start-on" aria-hidden="true">{{ continuingOn }}</small>
          </span>
          <!-- offline, the game here is the one to carry on, so there's no other to start -->
          <button
            v-if="online || !continuing"
            :type="continueFirst ? 'button' : 'submit'"
            :class="continueFirst ? undefined : 'primary'"
            :disabled="!valid || blocked"
            :ref="(el) => (refs.playButton.value = el as HTMLButtonElement | null)"
            @click="continueFirst && emit('play')"
          >
            <template v-if="playText">{{ playText }}</template>
            <Keyed v-else label="Play" :hidden="(changing ? ` ${as}` : ` ${as} as ${remembered}`) + (playingOn ? ` (${playingOn})` : '')" />
          </button>
        </div>
        <!-- already in Play's name -->
        <small v-if="playingOn" class="start-on" aria-hidden="true">{{ playingOn }}</small>
        <!-- online, it's on the new-game step, beside the only button it affects -->
        <VersionPicker v-else-if="!online && !continuing && !savedOn" />
        <p v-if="pressedFailure" role="alert">{{ pressedFailure }}</p>
        <div class="start-links">
          <button v-if="!changing" type="button" @click="change">Change Name</button>
          <button type="button" :ref="(el) => (refs.settingsButton.value = el as HTMLButtonElement | null)" @click="emit('settings')">Game <Keyed label="Settings…" /></button>
        </div>
      </template>
      <div v-if="!online" role="status">
        <p v-if="offlineReady" class="landing-ready">✓ Ready to play offline</p>
        <p v-else-if="coreFailed" class="first-download">{{ coreFailure(coreFailed) }}</p>
        <UpdateProgress v-else-if="firstDownload" class="first-download" :update="version.update" :text="firstDownloadText" :retry="version.retry" quiet />
        <UpdateProgress v-else-if="coresComing" class="first-download" :update="coresComing" text="Getting ready to play offline…" :retry="version.retry" quiet />
      </div>
    </form>
  </section>
</template>

<style scoped>
.start-card { display: flex; flex-direction: column; gap: 12px; overflow-wrap: anywhere; }
.start-card h1 { margin: 0; font: 400 38px/1.05 var(--display); color: var(--bright); }
/* about the buttons' height, so they come in without moving what's below */
.start-loading { min-height: 40px; color: var(--muted); }
.start-buttons { align-items: flex-start; }
.start-continue { display: flex; flex-direction: column; gap: 4px; }
.start-on { color: var(--muted); font-size: 12.5px; }
.first-download { color: var(--muted); font-size: 12.5px; }
</style>
