import { useRef, useState } from "preact/hooks";
import { type GameMode, homeAddress, playAddress } from "../port/modes";
import { playerName, saveName } from "../port/name";
import { headOf } from "../port/site-pages";
import { saveOptions, savedOptions } from "../port/options";
import { Leaderboard } from "../online/ui/Leaderboard";
import { LastOnlineGame, OnlineGames } from "../online/ui/OnlineGames";
import { GamesInProgress } from "../online/ui/GamesInProgress";
import { Achievements } from "../online/ui/Achievements";
import { AccountBar, HandlePrompt, SignInDialog } from "../online/ui/Account";
import { AccountNotes } from "../online/ui/AccountNotes";
import { OnlineChoice } from "../online/ui/OnlineChoice";
import { onlineAddress } from "../online/session";
import { useAccount } from "../online/ui/useAccount";
import { offlineGameUnder } from "../offline/progress";
import { DeviceGames } from "../offline/ui/DeviceGames";
import { AboutDialog } from "./dialogs/AboutDialog";
import { GameSettingsDialog } from "./dialogs/GameSettingsDialog";
import { Footer } from "./landing/Footer";
import { Help } from "./landing/Help";
import { Keyed, usePageKeys } from "./landing/keys";
import { SceneFrame } from "./landing/SceneFrame";
import { useName } from "./landing/name";
import { useOfflineReady } from "./landing/offline-ready";
import { StartFrame } from "./landing/StartFrame";
import { useTitle } from "./title";
import "@fontsource/vt323/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-600.css";

/** A mode's home, which loads none of the game; only the online one reaches the network. */
export function Landing({ mode, returning }: { mode: GameMode; returning: boolean }) {
  const online = mode === "online";
  const other: GameMode = online ? "offline" : "online";
  useTitle(headOf(mode, "home").title);
  const account = useAccount(online);
  const { profile } = account;
  const name = useName(profile?.handle);
  const [editingOptions, setEditingOptions] = useState(false);
  const [deletions, setDeletions] = useState(0);
  const [about, setAbout] = useState(false);
  const [choosingOnline, setChoosingOnline] = useState(false);
  // a reload would lose what's being typed
  const offlineReady = useOfflineReady(editingOptions || name.name !== name.remembered);
  const onlinePanels = online && !account.refused;
  // each asks once, as it appears, which has to be as the signed-in player
  const accountPanels = onlinePanels && !account.finishing;

  const refs = { form: useRef<HTMLFormElement>(null), playButton: useRef<HTMLButtonElement>(null), continueButton: useRef<HTMLButtonElement>(null), settingsButton: useRef<HTMLButtonElement>(null) };
  const otherLink = useRef<HTMLAnchorElement>(null);
  const aboutButton = useRef<HTMLButtonElement>(null);
  const dialogOpen = useRef(false);
  dialogOpen.current = editingOptions || about || choosingOnline || account.signingIn !== null;
  usePageKeys({ p: refs.playButton, c: refs.continueButton, s: refs.settingsButton, g: otherLink, a: aboutButton }, refs.form, dialogOpen);

  const { remembered, changing } = name;
  const playOffline = () => {
    const n = playerName(name.name);
    if (!n) return;
    // where the browser won't keep the name, the address carries it to the game
    const path = playAddress("offline");
    location.assign(saveName(n) ? path : `${path}?name=${encodeURIComponent(n)}`);
  };
  const chooseOnline = () => {
    const n = playerName(name.name);
    if (!n) return;
    saveName(n);
    setChoosingOnline(true);
  };
  const backFromOnline = () => {
    setChoosingOnline(false);
    setTimeout(() => refs.playButton.current?.focus());
  };
  const latest = account.latestOnline;
  const continuing = changing
    ? null
    : online
      ? latest && { as: latest.name, go: () => location.assign(onlineAddress(latest.name, { game: latest.game })) }
      : offlineGameUnder(remembered)
        ? { as: remembered, go: playOffline }
        : null;

  const goOther = (label: string, keyed?: boolean) => (
    <a class={`mode-switch to-${other}`} href={homeAddress(other)} ref={keyed ? otherLink : undefined}>
      {keyed ? <Keyed label={label} /> : label}
    </a>
  );
  return (
    <div class={`landing ${mode}`}>
      <header class={`landing-bar ${mode}`}>
        <span class="landing-title">
          nethack.app<span class={`mode-badge ${mode}`}>{online ? "Online" : "Offline"}</span>
        </span>
        <span class="landing-bar-end">
          {onlinePanels ? <AccountBar profile={profile} onSignIn={account.signIn} signingIn={account.finishing} onSignOut={account.signOut} /> : null}
          {goOther(online ? "Go Offline" : "Go Online", true)}
          <button class="bar-link" ref={aboutButton} onClick={() => setAbout(true)}>
            <Keyed label="About" />
          </button>
        </span>
      </header>
      <AccountNotes account={account} leave={(label) => goOther(label)} />
      <main class="landing-main">
        <div class="landing-col">
          {onlinePanels && profile?.signedIn && !profile.handle ? <HandlePrompt profile={profile} onProfile={account.setProfile} /> : null}
          <StartFrame
            mode={mode}
            name={name}
            signedIn={!!profile?.signedIn}
            onPlay={online ? chooseOnline : playOffline}
            continuing={continuing}
            choice={choosingOnline ? <OnlineChoice name={playerName(name.name)} onBack={backFromOnline} /> : null}
            onSettings={() => setEditingOptions(true)}
            offlineReady={offlineReady}
            refs={refs}
          />
          {accountPanels ? (
            <>
              {/* one is already the Continue button */}
              {account.inProgress.length > 1 ? <GamesInProgress games={account.inProgress} /> : null}
              <LastOnlineGame games={account.finished} onSignIn={profile && !profile.signedIn ? account.signIn : undefined} />
              {/* a deletion can change both */}
              <Achievements reload={deletions} />
            </>
          ) : null}
          {online ? null : <DeviceGames />}
          <Help open={!returning} />
          {online ? null : (
            <section class="frame landing-panel" aria-labelledby="play-online">
              <h2 class="frame-label" id="play-online">
                Play online
              </h2>
              <p>Finished online games go on the public high scores, where anyone can watch them. Sign in, and your games follow you to any device.</p>
              {goOther("Go Online")}
            </section>
          )}
        </div>
        <div class="landing-col">
          <SceneFrame hero={remembered && !changing ? remembered : null} notes={!returning} />
          {accountPanels ? <Leaderboard reload={deletions} /> : null}
        </div>
        {/* across both columns, as a row needs the width for its death and its actions */}
        {accountPanels ? <OnlineGames games={account.finished} onGames={account.setFinished} onDeleted={() => setDeletions((n) => n + 1)} /> : null}
      </main>
      <Footer />
      {editingOptions ? (
        <GameSettingsDialog
          text={savedOptions()}
          onDone={(text) => {
            if (text !== null && !saveOptions(text)) return false;
            setEditingOptions(false);
            return true;
          }}
        />
      ) : null}
      {about ? <AboutDialog onClose={() => setAbout(false)} /> : null}
      {account.signingIn ? <SignInDialog profile={account.signingIn.profile} games={account.gamesHere} start={account.signingIn.start} onProfile={account.setProfile} onClose={account.closeSignIn} /> : null}
    </div>
  );
}
