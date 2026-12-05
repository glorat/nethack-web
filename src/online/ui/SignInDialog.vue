<!-- Making an account of the player here, which keeps their games, or signing in to one they have, which doesn't. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { type Profile, signInFailure } from "../account";
import { createAccount, createAccountWithGoogle, loadProfile, resetPassword, signInWithGoogle, signInWithPassword } from "../server/api";
import type { SignInStart, SignInTab } from "./sign-in";
import VerifyEmail from "./VerifyEmail.vue";

const props = defineProps<{
  profile: Profile;
  /** The player's games here, which a new account keeps and signing in leaves behind. */
  games: number;
  start: SignInStart;
  /** Over a game in progress: New Account only, as signing in would leave the game behind, and the game's keys kept from it. */
  inGame?: boolean;
  /** What has to happen before the page leaves for Google. */
  beforeLeaving?: () => Promise<void>;
}>();
const emit = defineEmits<{ profile: [profile: Profile]; close: [] }>();

const tab = ref<SignInTab>(props.start.tab);
const email = ref(props.start.email ?? "");
const password = ref("");
const shown = ref(false);
const busy = ref(false);
const note = ref(props.start.note ?? "");
const taken = ref(props.start.taken ?? false);
const reset = ref<"" | "sent" | "needs email" | "failed">("");
const dialog = ref<HTMLDivElement | null>(null);
const verifying = computed(() => props.profile.email !== null && !props.profile.signedIn);
// on the way to Google, which can't be called back, once the game's moves have been sent
const leaving = ref(false);
const close = () => leaving.value || emit("close");

const onKey = (e: KeyboardEvent) => {
  // the game listens on window, and keys typed here aren't for it
  if (props.inGame) e.stopPropagation();
  if (e.key !== "Escape") return;
  e.preventDefault();
  close();
};
onMounted(() => window.addEventListener("keydown", onKey, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey, true));
const focusFirst = () => dialog.value?.querySelector<HTMLElement>("[data-first]")?.focus();
onMounted(focusFirst);
watch(verifying, focusFirst, { flush: "post" });

const fail = (e: unknown, withGoogle = false) => {
  console.warn("couldn't sign in", e);
  leaving.value = false;
  const code = (e as { code?: string }).code;
  taken.value = code === "taken";
  note.value = withGoogle ? "Couldn't sign in with Google. Try again." : signInFailure(code);
  busy.value = false;
};
const choose = (next: SignInTab) => {
  tab.value = next;
  note.value = "";
  taken.value = false;
  reset.value = "";
};
const submit = async () => {
  if (busy.value) return;
  busy.value = true;
  note.value = "";
  reset.value = "";
  try {
    await (tab.value === "new" ? createAccount(email.value, password.value) : signInWithPassword(email.value, password.value));
    const fresh = await loadProfile();
    if (fresh.signedIn) location.reload();
    else {
      busy.value = false;
      emit("profile", fresh);
    }
  } catch (e) {
    fail(e);
  }
};
const google = () => {
  busy.value = true;
  note.value = "";
  leaving.value = tab.value === "new";
  // making an account leaves for Google; signing in to one Google has just found doesn't
  (tab.value === "new" ? (props.beforeLeaving?.() ?? Promise.resolve()).then(createAccountWithGoogle) : signInWithGoogle().then(() => location.reload())).catch((e) => fail(e, true));
};
const sendReset = () => {
  note.value = "";
  if (!email.value) return void (reset.value = "needs email");
  resetPassword(email.value).then(
    () => (reset.value = "sent"),
    (e) => {
      console.warn("couldn't send a password reset", e);
      reset.value = "failed";
    },
  );
};
const arrow = (e: KeyboardEvent, t: SignInTab) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  e.preventDefault();
  choose(t === "new" ? "sign in" : "new");
  ((e.currentTarget as HTMLElement).parentElement?.querySelector(`[aria-controls][tabindex]:not([aria-selected="true"])`) as HTMLElement | null)?.focus();
};
const signInInstead = () => {
  choose("sign in");
  // this button goes with the note it ends
  document.getElementById("sign-in-tab-existing")?.focus();
};
const TABS = ["new", "sign in"] as const;
const tabId = (t: SignInTab) => `sign-in-tab-${t === "new" ? "new" : "existing"}`;
const gamesKept = (n: number) => (n === 1 ? "Your game comes with you." : `Your ${n} games come with you.`);
const gamesSwapped = (n: number) =>
  n === 1 ? "Signing in swaps your game here for that account's. New Account keeps it." : `Signing in swaps your ${n} games here for that account's. New Account keeps them.`;
</script>

<template>
  <div class="dialog-backdrop sign-in-backdrop">
    <div ref="dialog" :class="[inGame ? 'dialog' : 'frame', 'sign-in-dialog']" role="dialog" aria-modal="true" aria-labelledby="sign-in-title">
      <h2 :class="inGame ? 'dialog-title' : 'frame-label'" id="sign-in-title">{{ verifying ? "Check your email" : inGame ? "New Account" : "Account" }}</h2>
      <button type="button" class="dialog-close" aria-label="Close" :disabled="leaving" @click="close">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <VerifyEmail v-if="verifying" :email="profile.email!" @profile="(p) => emit('profile', p)" />
      <template v-else>
        <div v-if="!inGame" class="sign-in-tabs" role="tablist" aria-label="Account">
          <button
            v-for="t in TABS"
            :key="t"
            type="button"
            role="tab"
            :id="tabId(t)"
            :aria-selected="tab === t"
            aria-controls="sign-in-panel"
            :tabindex="tab === t ? 0 : -1"
            :data-first="tab === t ? '' : undefined"
            @click="choose(t)"
            @keydown="arrow($event, t)"
          >{{ t === "new" ? "New Account" : "Sign In" }}</button>
        </div>
        <div id="sign-in-panel" :role="inGame ? undefined : 'tabpanel'" :aria-labelledby="inGame ? undefined : tabId(tab)">
          <form class="sign-in-panel" @submit.prevent="submit">
            <p v-if="games > 0">{{ tab === "new" ? gamesKept(games) : gamesSwapped(games) }}</p>
            <button type="button" class="sign-in-google" :data-first="inGame ? '' : undefined" :disabled="busy" @click="google">
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
                <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
              </svg>{{ tab === "new" ? "Create Account with Google" : "Sign In with Google" }}</button>
            <p v-if="leaving && inGame" role="status">Saving this game, then on to Google…</p>
            <div class="sign-in-or" aria-hidden="true"><span />or<span /></div>
            <p v-if="note" class="sign-in-note" role="alert">
              {{ note }}
              <button v-if="taken && !inGame" type="button" class="link-inline" @click="signInInstead">Sign In Instead</button>
            </p>
            <label for="sign-in-email">Email</label>
            <input id="sign-in-email" v-model="email" type="email" required autocomplete="username" />
            <label for="sign-in-password">Password</label>
            <div class="sign-in-password">
              <input id="sign-in-password" v-model="password" :type="shown ? 'text' : 'password'" required minlength="6" :autocomplete="tab === 'new' ? 'new-password' : 'current-password'" />
              <button type="button" :aria-pressed="shown" @click="shown = !shown">{{ shown ? "Hide" : "Show" }}</button>
            </div>
            <div class="sign-in-row">
              <button type="submit" class="primary" :disabled="busy">{{ tab === "new" ? "Create Account" : "Sign In" }}</button>
              <button v-if="tab === 'sign in'" type="button" class="link-inline" @click="sendReset">Reset Password</button>
            </div>
            <p v-if="reset === 'sent'" role="status">If {{ email }} has an account, an email to set a new password is on its way.</p>
            <p v-if="reset === 'needs email'" role="alert">Enter your email, then choose Reset Password.</p>
            <p v-if="reset === 'failed'" role="alert">Couldn't send it. Check the email, and try again.</p>
            <p v-if="inGame" class="sign-in-aside">Already have an account? Sign in to it after this game.</p>
          </form>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.sign-in-dialog { position: relative; }
.sign-in-dialog .dialog-title { margin: 0; font-size: 1em; }
.sign-in-backdrop { align-items: flex-start; overflow-y: auto; padding: 12vh 16px 16px; user-select: auto; }
.sign-in-dialog .dialog-close { position: absolute; top: 8px; right: 8px; width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; padding: 0; background: none; border: none; color: var(--muted); }
.sign-in-dialog .dialog-close:hover { color: var(--bright); }
.sign-in-tabs { display: flex; gap: 4px; margin-bottom: 12px; border-bottom: 1px solid var(--rule); }
.sign-in-google { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 40px; color: var(--bright); font-weight: 600; }
.sign-in-or { display: flex; align-items: center; gap: 10px; color: var(--muted); font-size: 12.5px; }
.sign-in-or span { flex: 1; height: 1px; background: var(--rule); }
.sign-in-note { color: var(--danger); }
.sign-in-aside { color: var(--muted); font-size: 12.5px; }
.sign-in-password { display: flex; gap: 8px; }
.sign-in-password input { flex: 1; min-width: 0; }
/* a finger's target, as for every other button on a touch screen */
@media (pointer: coarse) {
  .sign-in-google { min-height: 44px; }
}
</style>
