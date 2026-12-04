<!-- Waiting for the player to open the link sent to their address, which signs them in here once they have. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import type { Profile } from "../account";
import { forgetAddress, loadProfile, resendVerification } from "../server/api";

defineProps<{ email: string }>();
const emit = defineEmits<{ profile: [profile: Profile] }>();

const RESEND_MS = 60_000;

const resent = ref<"" | "sent" | "failed">("");
// an email has only just gone, to make the account or sign in
const waiting = ref(true);
const forgetting = ref(false);
const cooled = setTimeout(() => (waiting.value = false), RESEND_MS);
// the link is opened in another tab, or on another device
const check = () => {
  if (document.visibilityState !== "visible") return;
  loadProfile().then(
    (p) => p.signedIn && location.reload(),
    (e) => console.warn("couldn't read the profile", e),
  );
};
onMounted(() => {
  addEventListener("focus", check);
  document.addEventListener("visibilitychange", check);
});
onBeforeUnmount(() => {
  clearTimeout(cooled);
  removeEventListener("focus", check);
  document.removeEventListener("visibilitychange", check);
});
const resend = () => {
  waiting.value = true;
  resendVerification().then(
    () => {
      resent.value = "sent";
      setTimeout(() => (waiting.value = false), RESEND_MS);
    },
    (e) => {
      console.warn("couldn't send the verification email", e);
      resent.value = "failed";
      setTimeout(() => (waiting.value = false), RESEND_MS);
    },
  );
};
const another = () => {
  forgetting.value = true;
  forgetAddress()
    .then(async (same) => (same ? emit("profile", await loadProfile()) : location.reload()))
    .catch((e) => {
      console.warn("couldn't forget the address", e);
      forgetting.value = false;
    });
};
</script>

<template>
  <div class="sign-in-panel">
    <p>
      Open the link sent to <strong>{{ email }}</strong>. You're signed in here as soon as you have.
    </p>
    <p class="sign-in-aside">Not there? Check your spam folder.</p>
    <p v-if="resent === 'sent'" role="status">Sent again. It can take a minute to arrive.</p>
    <p v-if="resent === 'failed'" role="alert">Couldn't send it. Try again.</p>
    <div class="sign-in-row">
      <button type="button" data-first="" :disabled="waiting" @click="resend">Send Again</button>
      <button type="button" class="link-inline" :disabled="forgetting" @click="another">Use Another Email</button>
    </div>
  </div>
</template>

<style scoped>
.sign-in-aside {
  color: var(--muted);
  font-size: 12.5px;
}
</style>
