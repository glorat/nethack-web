<!-- What came of signing in or out, whether the server can be reached, and whether the player was sent here for a new version and how it's arriving; the `leave` slot offers offline play instead. -->
<script setup lang="ts">
import { computed } from "vue";
import type { SiteUpdate } from "../../port/site-update";
import UpdateProgress from "../../ui/landing/UpdateProgress.vue";
import type { AccountState } from "./account";

const props = defineProps<{ account: AccountState; update: SiteUpdate; retry: () => void }>();

const SAFE = "Your games are safe.";
const updateText = computed(() => {
  switch (props.update.stage) {
    case "downloading":
      return `There's a new version of nethack.app. Downloading it… ${SAFE}`;
    case "ready":
      return `The new version of nethack.app is ready. Loading it… ${SAFE}`;
    case "held":
      return `The new version of nethack.app is ready. Close any other tab with a game open, and it loads. ${SAFE}`;
    case "failed":
      return `Couldn't download the new version of nethack.app. ${SAFE}`;
    case "none":
      return `There's a new version of nethack.app. Reload the page to get it. ${SAFE}`;
  }
  return "";
});
defineSlots<{ leave(props: { label: string }): unknown }>();
</script>

<template>
  <p v-if="account.signInFailed" class="landing-note" role="alert">Couldn't sign in. Try again, or keep playing as you are.</p>
  <p v-if="account.signOutFailed" class="landing-note" role="alert">Couldn't sign out. Try again.</p>
  <div v-if="account.outdated" class="landing-note"><UpdateProgress :update="update" :text="updateText" :retry="retry" /></div>
  <p v-if="account.signedOut" class="landing-note" role="status">You're signed out. Your games and handle are kept for when you sign in again.</p>
  <p v-if="account.refused" class="landing-note" role="alert">
    Online play isn't available in this browser right now, and your latest moves may not have been saved. Offline play still works. <slot name="leave" label="Go Offline" />
  </p>
  <p v-else-if="account.unreachable" class="landing-note" role="alert">
    Can't reach the server right now. Your games are safe and will be here when you're back. <slot name="leave" label="Play Offline Instead" />
  </p>
</template>

<style scoped>
/* in the page's flow, unlike the game's toast, so it never covers the bar's way out */
.landing-note { margin: 16px max(16px, calc((100% - 1088px) / 2)) 0; padding: 8px 12px; border: 1px solid var(--frame); }
</style>
