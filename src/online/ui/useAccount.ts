import { useEffect, useRef, useState } from "preact/hooks";
import { homeAddress } from "../../port/modes";
import type { Profile } from "../account";
import { finishSignIn, listOnlineGames, loadProfile, signOut } from "../server/api";
import { keepLastPlayer, lastPlayer } from "../last-player";
import type { GameSummary } from "../session";
import type { SignInStart } from "./Account";
import { useFinishedGames } from "./OnlineGames";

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

/** The online home's player: who they are, their games, and how signing in and out went. Asks nothing offline. */
export function useAccount(online: boolean) {
  const [refused] = useState(() => online && new URLSearchParams(location.search).has("refused"));
  const [inProgress, setInProgress] = useState<GameSummary[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [lastSeen] = useState(() => (online ? lastPlayer() : null));
  useEffect(() => {
    if (profile) keepLastPlayer(profile);
  }, [profile]);
  const [unreachable, setUnreachable] = useState(() => online && navigator.onLine === false);
  const loaded = useRef(false);
  useEffect(() => {
    if (!online || refused) return;
    const slow = setTimeout(() => !loaded.current && setUnreachable(true), SLOW_MS);
    return () => clearTimeout(slow);
  }, []);
  // asking again would only be refused again
  const [finishing, setFinishing] = useState(online && !refused);
  const [signInStart, setSignInStart] = useState<SignInStart | null>(null);
  const [askedToSignIn] = useState(() => online && new URLSearchParams(location.search).has("signin"));
  const [signInFailed, setSignInFailed] = useState(false);
  const [signedOut] = useState(() => online && new URLSearchParams(location.search).has("signedout"));
  const [signOutFailed, setSignOutFailed] = useState(false);
  useEffect(() => {
    // these notes are for how the page was reached, not for a reload later
    const params = new URLSearchParams(location.search);
    if (params.has("signedout") || params.has("refused") || params.has("signin")) history.replaceState(history.state, "", addressWithout("signedout", "refused", "signin"));
  }, []);
  useEffect(() => {
    if (!finishing) return;
    // a page Google sent back after signing in has its answer to read first; any other has none, and asks nothing
    finishSignIn()
      .then((back) => {
        if (back.kind === "taken")
          setSignInStart({ tab: "new", email: back.email ?? undefined, taken: true, note: back.byGoogle ? "There's already an account for that Google account." : "There's already an account for that email." });
        if (back.kind === "password account") setSignInStart({ tab: "sign in", email: back.email ?? undefined, note: "That email signs in with a password." });
      })
      .catch((e) => {
        console.warn("couldn't sign in", e);
        setSignInFailed(true);
      })
      .finally(() => setFinishing(false));
  }, []);
  useEffect(() => {
    // until a sign-in is finished, the player's games and profile are still the anonymous player's
    if (!online || finishing || refused) return;
    let failed = false;
    const lost = (what: string) => (e: unknown) => {
      console.warn(`couldn't ${what}`, e);
      failed = true;
      setUnreachable(true);
    };
    void Promise.all([
      listOnlineGames().then(setInProgress, lost("list online games")),
      loadProfile().then(setProfile, lost("read the profile")),
    ]).then(() => {
      loaded.current = true;
      // answered after all, if slowly
      if (!failed) setUnreachable(false);
    });
  }, [finishing]);
  useEffect(() => {
    if (!online) return;
    const gone = () => setUnreachable(true);
    addEventListener("offline", gone);
    return () => removeEventListener("offline", gone);
  }, []);
  useEffect(() => {
    // back from Google without signing in, the browser may show this page as it was left, waiting on Google
    const shown = (e: PageTransitionEvent) => e.persisted && setSignInStart(null);
    addEventListener("pageshow", shown);
    return () => removeEventListener("pageshow", shown);
  }, []);
  const signOutHere = () => {
    setSignOutFailed(false);
    signOut().then(
      () => {
        keepLastPlayer(null);
        location.assign(`${homeAddress("online")}?signedout`);
      },
      (e) => {
        console.warn("couldn't sign out", e);
        setSignOutFailed(true);
      },
    );
  };
  const [finished, setFinished] = useFinishedGames(online && !refused && !finishing);
  const gamesHere = inProgress.length + (finished?.length ?? 0);
  // a player with games here most likely wants to keep them, and one with none has nothing to lose by signing in
  const signIn = () => {
    setSignInFailed(false);
    setSignInStart({ tab: gamesHere > 0 ? "new" : "sign in" });
  };
  useEffect(() => {
    // the games here choose the tab it opens on
    if (askedToSignIn && profile && !profile.signedIn && finished !== null) signIn();
  }, [profile !== null, finished !== null]);
  const latestOnline = inProgress.reduce<GameSummary | null>((a, g) => (a && a.lastPlayedAt >= g.lastPlayedAt ? a : g), null);
  return {
    refused,
    unreachable,
    finishing,
    profile,
    /** Who to show as playing: the player once the server says, and until then whoever it last said. */
    shown: profile ?? lastSeen,
    setProfile,
    inProgress,
    latestOnline,
    finished,
    setFinished,
    gamesHere,
    /** The sign-in being made, for a player not signed in yet. */
    signingIn: signInStart !== null && profile !== null && !profile.signedIn ? { profile, start: signInStart } : null,
    closeSignIn: () => setSignInStart(null),
    signIn,
    signInFailed,
    signedOut,
    signOutFailed,
    signOut: signOutHere,
  };
}
