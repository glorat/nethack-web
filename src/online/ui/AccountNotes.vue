<!-- What came of signing in or out, and whether the server can be reached; the `leave` slot offers offline play instead. -->
<script setup lang="ts">
import type { AccountState } from "./useAccount";

defineProps<{ account: AccountState }>();
defineSlots<{ leave(props: { label: string }): unknown }>();
</script>

<template>
  <p v-if="account.signInFailed" class="landing-note" role="alert">Couldn't sign in. Try again, or keep playing as you are.</p>
  <p v-if="account.signOutFailed" class="landing-note" role="alert">Couldn't sign out. Try again.</p>
  <p v-if="account.signedOut" class="landing-note" role="status">You're signed out. Your games and handle are kept for when you sign in again.</p>
  <p v-if="account.refused" class="landing-note" role="alert">
    Online play isn't available in this browser right now, and your latest moves may not have been saved. Offline play still works. <slot name="leave" label="Go Offline" />
  </p>
  <p v-else-if="account.unreachable" class="landing-note" role="alert">
    Can't reach the server right now. Your games are safe and will be here when you're back. <slot name="leave" label="Play Offline Instead" />
  </p>
</template>
