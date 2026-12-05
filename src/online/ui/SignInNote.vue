<!-- During a game that would make this month's high scores, the way for a player whose games show as Anonymous to put their handle on it. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { HANDLE_FORMAT, HANDLE_HINT, type Profile, requestNote } from "../account";
import { askForHandle, finishSignIn, loadProfile, resendVerification } from "../server/api";
import { loadBoard } from "../server/public-data";
import { estimateScore, NOTE_FROM, type NoteState, notePlace, ordinal, parseNoted, placeOn, scoreSigns, withNoted } from "../sign-in-note";
import SignInDialog from "./SignInDialog.vue";

const props = defineProps<{
  /** The status line's fields. */
  status: Record<string, { text: string }>;
  /** Whether the core waits for a command, with nothing typed ahead. */
  ready: boolean;
  over: boolean;
  beforeLeaving: () => Promise<void>;
}>();

const KEY = "nethack.signInNote";
// set while the page is away at Google, making an account from the note
const AT_GOOGLE = "nethack.signInNoteGoogle";
// a lower minimum, for tests on the dev server
const FROM_KEY = "nethack.signInNoteFrom";

const read = (storage: () => Storage, key: string): string | null => {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
};
const write = (storage: () => Storage, key: string, value: string | null) => {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, value);
  } catch {}
};
const from = import.meta.env.DEV && read(() => localStorage, FROM_KEY) !== null ? Number(read(() => localStorage, FROM_KEY)) : NOTE_FROM;
const gameNow = () => new URLSearchParams(location.search).get("game");

const profile = ref<Profile | null>(null);
const board = ref<number[] | null>(null);
const noted = ref(parseNoted(read(() => localStorage, KEY)));
const notedHere = computed((): NoteState | null => noted.value.find(([g]) => g === gameNow())?.[1] ?? null);
const dialog = ref(false);
const trouble = ref("");
const handle = ref("");
const sending = ref<"" | "sending" | "failed">("");
const resent = ref<"" | "sent" | "failed">("");

const setNoted = (state: NoteState) => {
  const game = gameNow();
  if (!game) return;
  // read again, as another tab may have noted its own game since
  noted.value = withNoted(parseNoted(read(() => localStorage, KEY)), game, state);
  write(() => localStorage, KEY, JSON.stringify(noted.value));
};
const otherTab = (e: StorageEvent) => e.key === KEY && (noted.value = parseNoted(e.newValue));

onMounted(async () => {
  loadBoard("month").then(
    (entries) => (board.value = entries.flatMap((e) => (e.result.points === undefined ? [] : [e.result.points]))),
    (e) => console.warn("couldn't load this month's high scores", e),
  );
  const game = gameNow();
  if (game && read(() => sessionStorage, AT_GOOGLE) === game) {
    write(() => sessionStorage, AT_GOOGLE, null);
    const back = await finishSignIn().catch((e) => {
      console.warn("couldn't finish making the account", e);
      return null;
    });
    if (!back) trouble.value = "Couldn't make the account with Google. Try again.";
    else if (back.kind === "taken") trouble.value = `There's already an account for that ${back.byGoogle ? "Google account" : "email"}. Sign in to it after this game.`;
    else if (back.kind === "password account") trouble.value = "That email signs in with a password. Sign in to it after this game.";
  }
  loadProfile().then(
    (p) => (profile.value = p),
    (e) => console.warn("couldn't read the profile", e),
  );
});

// the most the game has shown of each, as experience can be drained and the hero can go back up
const most = ref({ exp: 0, depth: 1 });
watch(
  () => props.status,
  (status) => {
    const { exp = 0, depth = 1 } = scoreSigns(status);
    if (exp > most.value.exp || depth > most.value.depth) most.value = { exp: Math.max(exp, most.value.exp), depth: Math.max(depth, most.value.depth) };
  },
  { immediate: true },
);
const score = computed(() => estimateScore(most.value));
const place = computed(() => (board.value ? placeOn(score.value, board.value) : null));
watch(
  () => [props.ready, score.value, profile.value, board.value] as const,
  ([ready, score, p, b]) => {
    const game = gameNow();
    if (!ready || props.over || !game || !p || !b || notedHere.value) return;
    if (notePlace(score, b, p, from) !== null) setNoted("shown");
  },
);

const step = computed((): "new" | "verify" | "handle" | "done" | null => {
  const p = profile.value;
  if (props.over || !p || notedHere.value !== "shown") return null;
  if (!p.signedIn) return p.email ? "verify" : "new";
  return p.handle ? "done" : "handle";
});
const where = computed(() => (place.value ? `${ordinal(place.value)} on this month's high scores` : "on this month's high scores"));

// an address verified in another tab or on another device is found on coming back to this one
const recheck = () => {
  if (step.value !== "verify" || document.visibilityState !== "visible") return;
  loadProfile().then(
    (p) => (profile.value = p),
    (e) => console.warn("couldn't read the profile", e),
  );
};
onMounted(() => {
  addEventListener("storage", otherTab);
  addEventListener("focus", recheck);
  document.addEventListener("visibilitychange", recheck);
});
onBeforeUnmount(() => {
  removeEventListener("storage", otherTab);
  removeEventListener("focus", recheck);
  document.removeEventListener("visibilitychange", recheck);
});

const leaveForGoogle = async () => {
  await props.beforeLeaving();
  const game = gameNow();
  if (game) write(() => sessionStorage, AT_GOOGLE, game);
};
const fromDialog = (p: Profile) => {
  profile.value = p;
  // an account waiting for its address to be verified carries on in the note
  if (p.email) dialog.value = false;
};
const resend = () => {
  resent.value = "sent";
  resendVerification().catch((e) => {
    console.warn("couldn't send the verification email", e);
    resent.value = "failed";
  });
};
const valid = computed(() => HANDLE_FORMAT.test(handle.value));
const handleNote = computed(() => (profile.value && sending.value === "" ? requestNote(profile.value) : null));
const requestHandle = async () => {
  if (!valid.value || sending.value === "sending") return;
  sending.value = "sending";
  try {
    await askForHandle(handle.value);
    profile.value = await loadProfile();
    sending.value = "";
  } catch (e) {
    console.warn("couldn't ask for a handle", e);
    sending.value = "failed";
  }
};
</script>

<template>
  <div v-if="step" class="sign-in-note-bar" role="region" aria-label="Your place on the high scores" aria-live="polite">
    <template v-if="step === 'new'">
      <p>
        <span v-if="trouble" class="trouble" role="alert">{{ `${trouble} ` }}</span>This game would be {{ where }}, as Anonymous. Make an account to put your handle on it.
      </p>
      <div class="actions">
        <button type="button" @mousedown.prevent class="primary" @click="dialog = true">Make an Account…</button>
        <button type="button" @mousedown.prevent @click="setNoted('dismissed')">Not Now</button>
      </div>
    </template>
    <template v-else-if="step === 'verify'">
      <p>
        This game would be {{ where }}, as Anonymous until you verify your email. Open the link sent to {{ profile!.email }}.
        <span v-if="resent === 'sent'" role="status">Sent again.</span>
        <span v-if="resent === 'failed'" role="alert" class="trouble">Couldn't send it. Try again.</span>
      </p>
      <div class="actions">
        <button type="button" @mousedown.prevent :disabled="resent === 'sent'" @click="resend">Send Again</button>
        <button type="button" @mousedown.prevent @click="setNoted('dismissed')">Not Now</button>
      </div>
    </template>
    <form v-else-if="step === 'handle'" class="handle" @submit.prevent="requestHandle">
      <label for="note-handle">This game would be {{ where }}, as Anonymous. Choose a handle to put on it, and on all your games.</label>
      <div class="actions">
        <input id="note-handle" v-model="handle" maxlength="20" autocomplete="off" aria-describedby="note-handle-hint" @keydown.stop />
        <button type="submit" @mousedown.prevent class="primary" :disabled="!valid || sending === 'sending'">Request Handle</button>
        <button type="button" @mousedown.prevent @click="setNoted('dismissed')">Not Now</button>
      </div>
      <small id="note-handle-hint">{{ HANDLE_HINT }}</small>
      <p v-if="handleNote" role="alert" class="trouble">{{ handleNote }}</p>
      <p v-if="sending === 'sending'" role="status">Checking your handle…</p>
      <p v-if="sending === 'failed'" role="alert" class="trouble">Can't reach the server. Try again.</p>
    </form>
    <template v-else>
      <p role="status">This game is under your handle, {{ profile!.handle }}.</p>
      <div class="actions">
        <button type="button" @mousedown.prevent @click="setNoted('dismissed')">OK</button>
      </div>
    </template>
    <SignInDialog
      v-if="dialog && profile"
      :profile="profile"
      :games="1"
      :start="{ tab: 'new' }"
      in-game
      :before-leaving="leaveForGoogle"
      @profile="fromDialog"
      @close="dialog = false"
    />
  </div>
</template>

<style scoped>
.sign-in-note-bar {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  padding: 6px 10px;
  background: var(--panel);
  border-bottom: 1px solid var(--border);
  box-shadow: inset 3px 0 0 var(--accent);
  color: var(--bright);
}
.sign-in-note-bar p, .sign-in-note-bar label { margin: 0; flex: 1 1 320px; min-width: 0; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.handle { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; flex: 1; }
.handle small { flex-basis: 100%; color: var(--muted); }
.handle p { flex-basis: 100%; }
.trouble { color: var(--danger); }
</style>
