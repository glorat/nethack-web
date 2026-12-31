<!-- A mode's home: the way into a game, and the player's own games. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { playAddress } from "../../port/modes";
import { playerName, saveName } from "../../port/name";
import { chosenRuleset } from "../../port/ruleset-choice";
import type { Ruleset } from "../../port/rulesets";
import { saveOptions, savedOptions } from "../../port/options";
import { headOf } from "../../port/site-pages";
import Achievements from "../../online/ui/Achievements.vue";
import GamesInProgress from "../../online/ui/GamesInProgress.vue";
import HandlePrompt from "../../online/ui/HandlePrompt.vue";
import LastOnlineGame from "../../online/ui/LastOnlineGame.vue";
import Leaderboard from "../../online/ui/Leaderboard.vue";
import RecentGames from "../../online/ui/RecentGames.vue";
import OnlineChoice from "../../online/ui/OnlineChoice.vue";
import OnlineGames from "../../online/ui/OnlineGames.vue";
import WhatsNew from "../../online/ui/WhatsNew.vue";
import { useAccount } from "../../online/ui/account";
import { useSlow } from "../../online/ui/slow";
import { onlineAddress } from "../../online/session";
import { offlineGameUnder, offlineRulesetsInProgress } from "../../offline/progress";
import DeviceGames from "../../offline/ui/DeviceGames.vue";
import { chosen, preDownload, useWhenReady } from "../cores";
import GameSettingsDialog from "../dialogs/GameSettingsDialog.vue";
import { useTitle } from "../page-title";
import { useFrame, usePageState } from "./frame";
import Help from "./Help.vue";
import { usePageKeys } from "./keys";
import ModeSwitch from "./ModeSwitch.vue";
import { useName } from "./name";
import SceneFrame from "./SceneFrame.vue";
import StartFrame, { type StartButton, type StartRefs } from "./StartFrame.vue";

defineProps<{ returning: boolean }>();

const frame = useFrame();
const account = useAccount();
const online = frame.mode === "online";
useTitle(headOf(frame.mode, "home").title);
const name = useName(frame.mode, () => account.profile?.handle);
const { remembered, changing } = name;
const editingOptions = ref(false);
const choosingOnline = ref(false);
// a reload would lose what's being typed
usePageState(() => ({ busy: editingOptions.value || name.name.value !== remembered.value, dialogOpen: editingOptions.value || choosingOnline.value }));
const onlinePanels = computed(() => online && !account.refused);
// who's playing decides the greeting, the name and the game to continue, so none shows before it's known
const ready = computed(() => account.known || account.unreachable);
const slowToKnow = useSlow(() => !ready.value);
// each asks once, as it appears, which has to be as the signed-in player
const accountPanels = computed(() => onlinePanels.value && !account.finishing);

const refs: StartRefs = { form: ref(null), playButton: ref(null), continueButton: ref(null), settingsButton: ref(null) };
usePageKeys({ p: refs.playButton, c: refs.continueButton, s: refs.settingsButton }, refs.form, frame.dialogOpen);

// the versions to have ready: the one a new game is on, and each game's to carry on
const offlineInProgress = online ? [] : offlineRulesetsInProgress();
const needed = computed(() => [...new Set([chosen.value, ...(online ? account.inProgress.map((g) => g.ruleset) : offlineInProgress)])]);
watch(needed, (rulesets) => rulesets.forEach(preDownload), { immediate: true });
const { pressed, whenReady } = useWhenReady<StartButton>();

const playOffline = (ruleset: Ruleset = chosenRuleset(), button: StartButton = "play") => {
  const n = playerName(name.name.value);
  if (!n) return;
  const params = new URLSearchParams({ ruleset });
  // where the browser won't keep the name, the address carries it to the game
  if (!saveName("offline", n)) params.set("name", n);
  whenReady(button, ruleset, () => location.assign(`${playAddress("offline")}?${params}`));
};
const chooseOnline = () => {
  const n = playerName(name.name.value);
  if (!n) return;
  saveName("online", n);
  pressed.value = null;
  choosingOnline.value = true;
};
const backFromOnline = () => {
  choosingOnline.value = false;
  setTimeout(() => refs.playButton.value?.focus());
};
const continuing = computed(() => {
  const latest = account.latestOnline;
  // online, the game is the account's, whatever name is being typed
  if (online) return latest && { as: latest.name, on: latest.ruleset, go: () => whenReady("continue", latest.ruleset, () => location.assign(onlineAddress(latest.name, latest))) };
  if (changing.value) return null;
  const on = offlineGameUnder(remembered.value);
  return on ? { as: remembered.value, on, go: () => playOffline(on, "continue") } : null;
});
// a name typed that already has a game carries that game on, on its own version
const savedOn = computed(() => (online || !changing.value ? null : offlineGameUnder(playerName(name.name.value))));
const settingsDone = (text: string | null) => {
  if (text !== null && !saveOptions(text)) return false;
  editingOptions.value = false;
  return true;
};
</script>

<template>
  <main class="landing-main">
    <div class="landing-col">
      <HandlePrompt v-if="onlinePanels && account.profile?.signedIn && !account.profile.handle" :profile="account.profile" @profile="account.setProfile" />
      <StartFrame
        :mode="frame.mode"
        :name="name"
        :signed-in="!!account.shown?.signedIn"
        :continuing="continuing"
        :saved-on="savedOn"
        :choosing="choosingOnline"
        :ready="ready"
        :slow-to-ready="slowToKnow"
        :version="frame.version"
        :needed="needed"
        :pressed="pressed"
        :blocked="online && account.outdated && frame.version.behind"
        :refs="refs"
        @play="online ? chooseOnline() : playOffline(savedOn ?? undefined)"
        @settings="editingOptions = true"
      >
        <template #choice><OnlineChoice :name="playerName(name.name.value)" @back="backFromOnline" @sign-in="account.signIn" /></template>
      </StartFrame>
      <WhatsNew v-if="online && !choosingOnline" :returning="returning" @closed="refs.form.value?.querySelector<HTMLElement>('input, button:not(:disabled)')?.focus()" />
      <template v-if="accountPanels">
        <!-- one is already the Continue button -->
        <GamesInProgress v-if="account.inProgress.length > 1" :games="account.inProgress" />
        <LastOnlineGame :games="account.finished" :can-sign-in="!!account.profile && !account.profile.signedIn" @sign-in="account.signIn" />
        <OnlineGames :games="account.finished" />
        <Achievements />
      </template>
      <DeviceGames v-if="!online" />
      <Help :open="!returning" />
      <section v-if="!online" class="frame landing-panel" aria-labelledby="play-online">
        <h2 class="frame-label" id="play-online">Play online</h2>
        <p>Finished online games go on the public high scores, where anyone can watch them. Sign in, and your games follow you to any device.</p>
        <ModeSwitch to="online" label="Go Online" />
      </section>
    </div>
    <div class="landing-col">
      <SceneFrame :hero="ready && remembered && !changing ? remembered : null" :notes="!returning" />
      <Leaderboard v-if="accountPanels" />
      <RecentGames v-if="accountPanels" :your-handle="account.shown?.handle ?? null" />
    </div>
  </main>
  <GameSettingsDialog v-if="editingOptions" :text="savedOptions()" :on-done="settingsDone" />
</template>

<style scoped>
.landing-main { display: grid; grid-template-columns: minmax(300px, 360px) minmax(0, 1fr); gap: 28px; align-items: start; max-width: 1120px; margin: 0 auto; padding: 32px 16px; }
.landing-col { display: grid; gap: 28px; align-content: start; min-width: 0; }
@media (max-width: 900px) {
  /* one column: the way in, then the room, then the rest */
  .landing-main { display: flex; flex-direction: column; align-items: stretch; gap: 28px; }
  .landing-col { display: contents; }
}
</style>
