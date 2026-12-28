import { useQueryCache } from "@pinia/colada";
import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import { homeAddress, placeOf } from "../../port/modes";
import { forgetName } from "../../port/name";
import type { Profile } from "../account";
import { finishSignIn, listOnlineGames, loadProfile, signOut } from "../server/api";
import { forgetOwnCopies } from "../last-copy";
import { keepLastPlayer, lastPlayer, samePlayer } from "../last-player";
import type { GameSummary } from "../session";
import { useFinishedGames } from "./queries";
import type { SignInStart } from "./sign-in";

// how long the online home waits before saying it can't reach the server; reCAPTCHA blocked never answers at all
const SLOW_MS = 8000;

/** This page's address without the given parameters. */
function addressWithout(...names: string[]): string {
  const params = new URLSearchParams(location.search);
  for (const name of names) params.delete(name);
  const search = params.toString();
  return `${location.pathname}${search ? `?${search}` : ""}`;
}

export type AccountState = ReturnType<typeof useAccount>;

/**
 * The online home's player: who they are, their games, how signing in and out went, and whether a game page sent them
 * here for a new version. Asks nothing offline, and a page is one mode or the other for as long as it's open.
 */
export const useAccount = defineStore("account", () => {
  const online = placeOf(location.pathname)?.mode === "online";
  const params = new URLSearchParams(location.search);
  const refused = online && params.has("refused");
  const askedToSignIn = online && params.has("signin");
  const signedOut = online && params.has("signedout");
  const outdated = online && params.has("outdated");
  // these notes are for how the page was reached, not for a reload later
  if (params.has("signedout") || params.has("refused") || params.has("signin") || params.has("outdated"))
    history.replaceState(history.state, "", addressWithout("signedout", "refused", "signin", "outdated"));

  const inProgress = ref<GameSummary[]>([]);
  const profile = ref<Profile | null>(null);
  /** Whether the server has said who's playing and what they have going, or failed to. */
  const known = ref(!online || refused);
  const lastSeen = online ? lastPlayer() : null;
  watch(profile, (p, before) => {
    if (!p) return;
    // the lists kept from before were another player's
    if (!samePlayer(before ?? lastSeen, p)) forgetOwnCopies();
    keepLastPlayer(p);
  });
  const unreachable = ref(online && navigator.onLine === false);
  let loaded = false;
  // asking again would only be refused again
  const finishing = ref(online && !refused);
  const signInStart = ref<SignInStart | null>(null);
  const signInFailed = ref(false);
  const signOutFailed = ref(false);

  if (online && !refused) setTimeout(() => !loaded && (unreachable.value = true), SLOW_MS);
  if (online) addEventListener("offline", () => (unreachable.value = true));
  // back from Google without signing in, the browser may show this page as it was left, waiting on Google
  addEventListener("pageshow", (e: PageTransitionEvent) => e.persisted && (signInStart.value = null));

  if (finishing.value)
    // a page Google sent back after signing in has its answer to read first; any other has none, and asks nothing
    finishSignIn()
      .then((back) => {
        if (back.kind === "taken")
          signInStart.value = { tab: "new", email: back.email ?? undefined, taken: true, note: back.byGoogle ? "There's already an account for that Google account." : "There's already an account for that email." };
        if (back.kind === "password account") signInStart.value = { tab: "sign in", email: back.email ?? undefined, note: "That email signs in with a password." };
      })
      .catch((e) => {
        console.warn("couldn't sign in", e);
        signInFailed.value = true;
      })
      .finally(() => (finishing.value = false));

  const cache = useQueryCache();
  const loadPlayer = () => {
    let failed = false;
    const lost = (what: string) => (e: unknown) => {
      console.warn(`couldn't ${what}`, e);
      failed = true;
      unreachable.value = true;
    };
    void Promise.all([
      listOnlineGames().then((g) => (inProgress.value = g), lost("list online games")),
      loadProfile().then((p) => (profile.value = p), lost("read the profile")),
    ]).then(() => {
      loaded = true;
      known.value = true;
      if (failed || !unreachable.value) return;
      // answered after all, if slowly
      unreachable.value = false;
      // what couldn't be had while the note showed is asked for again
      void cache.invalidateQueries({ status: "error" });
    });
  };
  watch(
    finishing,
    (now) => {
      // until a sign-in is finished, the player's games and profile are still the anonymous player's
      if (!online || now || refused) return;
      loadPlayer();
    },
    { immediate: true },
  );
  // the connection back, or the player back at the page, is when the note may no longer be true
  const askAgain = () => !finishing.value && unreachable.value && document.visibilityState === "visible" && loadPlayer();
  if (online && !refused) {
    addEventListener("online", askAgain);
    document.addEventListener("visibilitychange", askAgain);
  }

  const signOutHere = () => {
    signOutFailed.value = false;
    signOut().then(
      () => {
        keepLastPlayer(null);
        forgetOwnCopies();
        forgetName("online");
        location.assign(`${homeAddress("online")}?signedout`);
      },
      (e) => {
        console.warn("couldn't sign out", e);
        signOutFailed.value = true;
      },
    );
  };
  const finishedGames = useFinishedGames(() => online && !refused && !finishing.value);
  /** The games to show, which may be the last copy while the server is asked. */
  const finished = computed(() => finishedGames.data.value ?? null);
  /** The games as the server says, for what depends on them. */
  const finishedKnown = computed(() => (finishedGames.isPlaceholderData.value ? null : finished.value));
  const gamesHere = computed(() => inProgress.value.length + (finishedKnown.value?.length ?? 0));
  // a player with games here most likely wants to keep them, and one with none has nothing to lose by signing in
  const signIn = () => {
    signInFailed.value = false;
    signInStart.value = { tab: gamesHere.value > 0 ? "new" : "sign in" };
  };
  watch([() => profile.value !== null, () => finishedKnown.value !== null], () => {
    // the games here choose the tab it opens on
    if (askedToSignIn && profile.value && !profile.value.signedIn && finishedKnown.value !== null) signIn();
  });
  return {
    refused,
    outdated,
    unreachable,
    finishing,
    known,
    profile,
    /** Who to show as playing: the player once the server says, and until then whoever it last said. */
    shown: computed(() => profile.value ?? lastSeen),
    setProfile: (p: Profile) => (profile.value = p),
    inProgress,
    latestOnline: computed(() => inProgress.value.reduce<GameSummary | null>((a, g) => (a && a.lastPlayedAt >= g.lastPlayedAt ? a : g), null)),
    finished,
    /** The server couldn't say, and there's no last copy to show instead. */
    finishedFailed: computed(() => finishedGames.error.value !== null && finished.value === null),
    gamesHere,
    /** The sign-in being made, for a player not signed in yet. */
    signingIn: computed(() => (signInStart.value !== null && profile.value !== null && !profile.value.signedIn ? { profile: profile.value, start: signInStart.value } : null)),
    closeSignIn: () => (signInStart.value = null),
    signIn,
    signInFailed,
    signedOut,
    signOutFailed,
    signOut: signOutHere,
  };
});
