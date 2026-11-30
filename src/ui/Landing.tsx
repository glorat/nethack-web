import { type ComponentChildren, createContext, type RefObject } from "preact";
import { useContext, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { type GameMode, homeAddress, type Page, playAddress } from "../port/modes";
import { periodOf } from "../port/high-scores";
import { playerName, saveName } from "../port/name";
import { headOf } from "../port/site-pages";
import { saveOptions, savedOptions } from "../port/options";
import { Leaderboard } from "../online/ui/Leaderboard";
import { HighScores } from "../online/ui/HighScores";
import { Profile } from "../online/ui/Profile";
import { LastOnlineGame, OnlineGames } from "../online/ui/OnlineGames";
import { GamesInProgress } from "../online/ui/GamesInProgress";
import { Achievements } from "../online/ui/Achievements";
import { AccountBar, HandlePrompt, SignInDialog } from "../online/ui/Account";
import { AccountNotes } from "../online/ui/AccountNotes";
import { OnlineChoice } from "../online/ui/OnlineChoice";
import { onlineAddress } from "../online/session";
import { type AccountState, useAccount } from "../online/ui/useAccount";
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

/** What the frame around a mode's pages shares with the page inside it. */
interface Frame {
  mode: GameMode;
  account: AccountState;
  offlineReady: boolean;
  /** Something on the page is being typed, which a reload to a new version would lose: `usePageState` sets it. */
  busy: RefObject<boolean>;
  /** One of the page's own dialogs is open: `usePageState` sets it. */
  pageDialog: RefObject<boolean>;
  /** Whether any dialog is open, the frame's or the page's. */
  dialogOpen: () => boolean;
}

const FrameContext = createContext<Frame | null>(null);
const useFrame = () => useContext(FrameContext)!;

/** Tells the frame what the page is doing, until the page goes, so the next page doesn't inherit it. */
function usePageState({ busy, dialogOpen }: { busy: boolean; dialogOpen: boolean }) {
  const frame = useFrame();
  useLayoutEffect(() => {
    frame.busy.current = busy;
    frame.pageDialog.current = dialogOpen;
  }, [busy, dialogOpen]);
  useLayoutEffect(
    () => () => {
      frame.busy.current = false;
      frame.pageDialog.current = false;
    },
    [],
  );
}

/**
 * A mode's pages other than the game: the same frame around each, kept as the page inside it changes, so the player
 * and their games load once. Only the online one reaches the network.
 */
export function ModePages({ mode, page, handle, returning }: { mode: GameMode; page: Exclude<Page, "play" | "watch">; handle?: string; returning: boolean }) {
  return (
    <ModeFrame mode={mode} page={page} view={handle ? `${page}/${handle}` : page}>
      {page === "scores" ? <Scores /> : page === "players" && handle ? <Player handle={handle} /> : <Home returning={returning} />}
    </ModeFrame>
  );
}

/** The way to the other mode's home, in that mode's colour. */
function ModeSwitch({ to, label, keyed }: { to: GameMode; label: string; keyed?: RefObject<HTMLAnchorElement | null> }) {
  return (
    <a class={`mode-switch to-${to}`} href={homeAddress(to)} ref={keyed}>
      {keyed ? <Keyed label={label} /> : label}
    </a>
  );
}

/** `view` names what's shown, a page or one player's profile, so the frame knows when it changes. */
function ModeFrame({ mode, page, view, children }: { mode: GameMode; page: Page; view: string; children: ComponentChildren }) {
  const online = mode === "online";
  const other: GameMode = online ? "offline" : "online";
  const account = useAccount(online);
  const { profile } = account;
  const [about, setAbout] = useState(false);
  const busy = useRef(false);
  const pageDialog = useRef(false);
  const frameDialog = useRef(false);
  frameDialog.current = about || account.signingIn !== null;
  const dialogOpen = () => frameDialog.current || pageDialog.current;
  const offlineReady = useOfflineReady(() => busy.current);
  const otherLink = useRef<HTMLAnchorElement>(null);
  const aboutButton = useRef<HTMLButtonElement>(null);
  usePageKeys({ g: otherLink, a: aboutButton }, null, dialogOpen);
  // the frame scrolls, and a page reached in place starts at its top
  const scroller = useRef<HTMLDivElement>(null);
  const shown = useRef(view);
  useLayoutEffect(() => {
    if (shown.current !== view) scroller.current?.scrollTo(0, 0);
    shown.current = view;
  }, [view]);
  return (
    <FrameContext.Provider value={{ mode, account, offlineReady, busy, pageDialog, dialogOpen }}>
      <div class={`landing ${mode}`} ref={scroller}>
        <header class={`landing-bar ${mode}`}>
          <span class="landing-title">
            {/* a link back from the mode's other pages; on the home it would only add a step to Back */}
            {page === "home" ? (
              "nethack.app"
            ) : (
              <a class="home-link" href={homeAddress(mode)}>
                nethack.app
              </a>
            )}
            <span class={`mode-badge ${mode}`}>{online ? "Online" : "Offline"}</span>
          </span>
          <span class="landing-bar-end">
            {online && !account.refused ? <AccountBar profile={profile} onSignIn={account.signIn} signingIn={account.finishing} onSignOut={account.signOut} /> : null}
            {page === "home" ? null : (
              <a class="bar-link" href={homeAddress(mode)}>
                Play
              </a>
            )}
            <ModeSwitch to={other} label={online ? "Go Offline" : "Go Online"} keyed={otherLink} />
            <button class="bar-link" ref={aboutButton} onClick={() => setAbout(true)}>
              <Keyed label="About" />
            </button>
          </span>
        </header>
        <AccountNotes account={account} leave={(label) => <ModeSwitch to={other} label={label} />} />
        {children}
        <Footer />
        {about ? <AboutDialog onClose={() => setAbout(false)} /> : null}
        {account.signingIn ? <SignInDialog profile={account.signingIn.profile} games={account.gamesHere} start={account.signingIn.start} onProfile={account.setProfile} onClose={account.closeSignIn} /> : null}
      </div>
    </FrameContext.Provider>
  );
}

/** Online's high scores, for the period the address names. */
function Scores() {
  const { account } = useFrame();
  useTitle(headOf("online", "scores").title);
  return <HighScores period={periodOf(useLocation().query.when)} yourHandle={account.profile?.handle ?? null} />;
}

/** A player's public profile, by their handle. */
function Player({ handle }: { handle: string }) {
  const { account } = useFrame();
  // a profile of its own for each player, so nothing of the last one shows under the next one's address
  return <Profile key={handle.toLowerCase()} handle={handle} yourHandle={account.profile?.handle ?? null} />;
}

/** A mode's home: the way into a game, and the player's own games. */
function Home({ returning }: { returning: boolean }) {
  const { mode, account, offlineReady, dialogOpen } = useFrame();
  const online = mode === "online";
  useTitle(headOf(mode, "home").title);
  const { profile } = account;
  const name = useName(profile?.handle);
  const [editingOptions, setEditingOptions] = useState(false);
  const [deletions, setDeletions] = useState(0);
  const [choosingOnline, setChoosingOnline] = useState(false);
  // a reload would lose what's being typed
  usePageState({ busy: editingOptions || name.name !== name.remembered, dialogOpen: editingOptions || choosingOnline });
  const onlinePanels = online && !account.refused;
  // each asks once, as it appears, which has to be as the signed-in player
  const accountPanels = onlinePanels && !account.finishing;

  const refs = { form: useRef<HTMLFormElement>(null), playButton: useRef<HTMLButtonElement>(null), continueButton: useRef<HTMLButtonElement>(null), settingsButton: useRef<HTMLButtonElement>(null) };
  usePageKeys({ p: refs.playButton, c: refs.continueButton, s: refs.settingsButton }, refs.form, dialogOpen);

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

  return (
    <>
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
              <ModeSwitch to="online" label="Go Online" />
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
    </>
  );
}
