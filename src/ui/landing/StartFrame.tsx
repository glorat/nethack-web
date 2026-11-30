import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { GameMode } from "../../port/modes";
import { playerName } from "../../port/name";
import { PITCH } from "../../port/pitch";
import { PLAY_ANYWAY_KEY, screenAdvice } from "../../port/screen-fit";
import { Keyed } from "./keys";
import type { NameState } from "./name";

export interface StartRefs {
  form: RefObject<HTMLFormElement | null>;
  playButton: RefObject<HTMLButtonElement | null>;
  continueButton: RefObject<HTMLButtonElement | null>;
  settingsButton: RefObject<HTMLButtonElement | null>;
}

/** The Play frame: who's playing, and the game to start or carry on. What each does is the mode's, from the page. */
export function StartFrame({
  mode,
  name: { remembered, changing, change, name, setName },
  signedIn,
  onPlay,
  continuing,
  choice,
  onSettings,
  offlineReady,
  refs,
}: {
  mode: GameMode;
  name: NameState;
  signedIn: boolean;
  /** Plays as the name given. */
  onPlay: () => void;
  /** The game to carry on, and its character's name. */
  continuing: { as: string; go: () => void } | null;
  /** In place of the buttons, while the player chooses how to play. */
  choice: ComponentChildren | null;
  onSettings: () => void;
  offlineReady: boolean;
  refs: StartRefs;
}) {
  const online = mode === "online";
  const advice = useScreenAdvice();
  const [playAnyway, setPlayAnyway] = useState(() => localStorage.getItem(PLAY_ANYWAY_KEY) === "1");
  const valid = playerName(name).length > 0;
  const as = online ? "Online" : "Offline";
  // as the game greets the character, not the player's handle
  const greeting = remembered && !changing ? `Hello ${remembered}, welcome to NetHack!` : "Welcome to NetHack!";
  return (
    <section class="frame start-frame" aria-labelledby="start-title">
      <div class="frame-label" aria-hidden="true">
        Play
      </div>
      <form
        class="start-card"
        ref={refs.form}
        onSubmit={(e) => {
          e.preventDefault();
          // Enter does what's highlighted
          if (continuing) continuing.go();
          else onPlay();
        }}
      >
        <h1 id="start-title">{greeting}</h1>
        <p class="start-sub">
          {continuing ? "" : `${PITCH} `}
          {online ? `Finished games go on the public high scores.${signedIn ? "" : " Sign in, and your games follow you to any device."}` : "Your games stay in this browser, seen by no one else, and aren't backed up."}
        </p>
        {advice !== "none" && !playAnyway && !choice ? (
          <SmallScreen
            advice={advice}
            onPlayAnyway={() => {
              localStorage.setItem(PLAY_ANYWAY_KEY, "1");
              setPlayAnyway(true);
            }}
          />
        ) : choice ? (
          choice
        ) : (
          <>
            {changing ? (
              <>
                <label for="name">Who are you?</label>
                <input id="name" value={name} autofocus maxLength={31} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
              </>
            ) : null}
            <div class="start-buttons">
              {continuing ? (
                <button type="submit" class="primary" disabled={!online && !valid} ref={refs.continueButton}>
                  <Keyed label="Continue" hidden={` ${as} as ${continuing.as}`} />
                </button>
              ) : null}
              {/* offline, the game here is the one to carry on, so there's no other to start */}
              {online || !continuing ? (
                <button type={continuing ? "button" : "submit"} class={continuing ? undefined : "primary"} disabled={!valid} ref={refs.playButton} onClick={continuing ? onPlay : undefined}>
                  <Keyed label="Play" hidden={changing ? ` ${as}` : ` ${as} as ${remembered}`} />
                </button>
              ) : null}
            </div>
            <div class="start-links">
              {changing ? null : (
                <button type="button" onClick={change}>
                  Change Name
                </button>
              )}
              <button type="button" ref={refs.settingsButton} onClick={onSettings}>
                Game <Keyed label="Settings…" />
              </button>
            </div>
          </>
        )}
        {!online && offlineReady ? <p class="landing-ready">✓ Ready to play offline</p> : null}
      </form>
    </section>
  );
}

/** Whether this screen is too narrow for a game, and what would fit, kept up to date as a tablet turns. */
function useScreenAdvice() {
  const read = () => screenAdvice(innerWidth, Math.max(screen.width, screen.height), matchMedia("(pointer: coarse)").matches);
  const [advice, setAdvice] = useState(read);
  useEffect(() => {
    const changed = () => setAdvice(read());
    addEventListener("resize", changed);
    return () => removeEventListener("resize", changed);
  }, []);
  return advice;
}

function SmallScreen({ advice, onPlayAnyway }: { advice: "turn" | "bigger"; onPlayAnyway: () => void }) {
  const [copied, setCopied] = useState(false);
  const sendLink = async () => {
    const url = `${location.origin}${location.pathname}`;
    if (navigator.share) {
      // cancelling the share sheet rejects, and needs no answer
      await navigator.share({ title: "nethack.app", url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url).then(() => setCopied(true), () => undefined);
  };
  return (
    <>
      <p class="start-advice">{advice === "turn" ? "Turn your tablet sideways to play." : "NetHack needs a bigger screen. Play on a computer, or on a tablet held sideways."}</p>
      {advice === "bigger" ? (
        <div class="start-buttons">
          <button type="button" class="primary" onClick={() => void sendLink()}>
            Send Me the Link
          </button>
        </div>
      ) : null}
      {copied ? <p class="start-sub" role="status">Link copied.</p> : null}
      <div class="start-links">
        <button type="button" onClick={onPlayAnyway}>
          Play Anyway
        </button>
      </div>
    </>
  );
}
