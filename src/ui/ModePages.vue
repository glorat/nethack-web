<!--
  A mode's pages other than the game: the same frame around each, kept as the page inside it changes, so the player
  and their games load once. Only the online one reaches the network beyond the site's own files. `when` is the
  address's period for the high scores.
-->
<script setup lang="ts">
import { computed, markRaw, provide, reactive, ref, watch, watchEffect } from "vue";
import { DISCORD_URL } from "../port/community";
import { type GameMode, homeAddress, type Page } from "../port/modes";
import { periodOf } from "../port/high-scores";
import { headOf } from "../port/site-pages";
import AccountBar from "../online/ui/AccountBar.vue";
import AccountNotes from "../online/ui/AccountNotes.vue";
import Firsts from "../online/ui/Firsts.vue";
import Games from "../online/ui/Games.vue";
import HighScores from "../online/ui/HighScores.vue";
import News from "../online/ui/News.vue";
import OnlineLinks from "../online/ui/OnlineLinks.vue";
import Playing from "../online/ui/Playing.vue";
import Profile from "../online/ui/Profile.vue";
import Recent from "../online/ui/Recent.vue";
import SignInDialog from "../online/ui/SignInDialog.vue";
import { useAccount } from "../online/ui/account";
import AboutDialog from "./dialogs/AboutDialog.vue";
import Footer from "./landing/Footer.vue";
import { FRAME } from "./landing/frame";
import Home from "./landing/Home.vue";
import Keyed from "./landing/Keyed.vue";
import { usePageKeys } from "./landing/keys";
import ModeSwitch from "./landing/ModeSwitch.vue";
import { useSiteVersion } from "./landing/site-version";
import "@fontsource/vt323/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-600.css";

const props = defineProps<{ mode: GameMode; page: Exclude<Page, "play" | "watch">; handle?: string; when?: string; returning: boolean }>();

const online = props.mode === "online";
const other: GameMode = online ? "offline" : "online";
const account = useAccount();
const about = ref(false);
const pageState = markRaw({ busy: false, dialogOpen: false });
const dialogOpen = () => about.value || account.signingIn !== null || pageState.dialogOpen;
const version = useSiteVersion(() => pageState.busy, account.outdated);
const otherLink = ref<HTMLElement | null>(null);
const aboutButton = ref<HTMLButtonElement | null>(null);
usePageKeys({ g: otherLink, a: aboutButton }, null, dialogOpen);
provide(FRAME, reactive({ mode: props.mode, version, dialogOpen, pageState }));

/** What's shown, a page or one player's profile, so the frame knows when it changes. */
const view = computed(() => (props.handle ? `${props.page}/${props.handle}` : props.page));
// the frame scrolls, and a page reached in place starts at its top
const scroller = ref<HTMLDivElement | null>(null);
watch(view, () => scroller.value?.scrollTo(0, 0), { flush: "post" });

const yourHandle = computed(() => account.shown?.handle ?? null);
watchEffect(() => {
  if (props.page === "scores" || props.page === "firsts" || props.page === "playing" || props.page === "recent" || props.page === "games" || props.page === "news") document.title = headOf("online", props.page).title;
});
</script>

<template>
  <div ref="scroller" :class="`landing ${mode}`">
    <header :class="`landing-bar ${mode}`">
      <span class="landing-title">
        <!-- a link back from the mode's other pages; on the home it would only add a step to Back -->
        <template v-if="page === 'home'">nethack.app</template>
        <a v-else class="home-link" :href="homeAddress(mode)">nethack.app</a>
        <span :class="`mode-badge ${mode}`">{{ online ? "Online" : "Offline" }}</span>
      </span>
      <OnlineLinks v-if="online" :page="page" />
      <span class="landing-bar-end">
        <AccountBar v-if="online && !account.refused" :profile="account.shown" :signing-in="account.finishing" @sign-in="account.signIn" @sign-out="account.signOut" />
        <a v-if="page !== 'home'" class="bar-link" :href="homeAddress(mode)">Play</a>
        <ModeSwitch :to="other" :label="online ? 'Go Offline' : 'Go Online'" :keyed="(el) => (otherLink = el)" />
        <a class="bar-link" :href="DISCORD_URL" target="_blank" rel="noopener">Discord</a>
        <button ref="aboutButton" class="bar-link" @click="about = true"><Keyed label="About" /></button>
      </span>
    </header>
    <AccountNotes :account="account" :update="version.update" :behind="version.behind" :retry="version.retry">
      <template #leave="{ label }"><ModeSwitch :to="other" :label="label" /></template>
    </AccountNotes>
    <HighScores v-if="page === 'scores'" :period="periodOf(when)" :your-handle="yourHandle" />
    <Firsts v-else-if="page === 'firsts'" />
    <Playing v-else-if="page === 'playing'" />
    <Recent v-else-if="page === 'recent'" :your-handle="yourHandle" />
    <Games v-else-if="page === 'games'" />
    <News v-else-if="page === 'news'" />
    <!-- a profile of its own for each player, so nothing of the last one shows under the next one's address -->
    <Profile v-else-if="page === 'players' && handle" :key="handle.toLowerCase()" :handle="handle" :your-handle="yourHandle" />
    <Home v-else :returning="returning" />
    <Footer :online="online" />
    <AboutDialog v-if="about" @close="about = false" />
    <SignInDialog
      v-if="account.signingIn"
      :profile="account.signingIn.profile"
      :games="account.gamesHere"
      :start="account.signingIn.start"
      @profile="account.setProfile"
      @close="account.closeSignIn"
    />
  </div>
</template>

<style scoped>
.landing-bar-end { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: baseline; gap: 4px 18px; }
</style>
