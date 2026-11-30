import type { ComponentChildren } from "preact";
import type { AccountState } from "./useAccount";

/** What came of signing in or out, and whether the server can be reached; `leave` offers offline play instead. */
export function AccountNotes({ account, leave }: { account: AccountState; leave: (label: string) => ComponentChildren }) {
  return (
    <>
      {account.signInFailed && (
        <p class="landing-note" role="alert">
          Couldn't sign in. Try again, or keep playing as you are.
        </p>
      )}
      {account.signOutFailed && (
        <p class="landing-note" role="alert">
          Couldn't sign out. Try again.
        </p>
      )}
      {account.signedOut && (
        <p class="landing-note" role="status">
          You're signed out. Your games and handle are kept for when you sign in again.
        </p>
      )}
      {account.refused ? (
        <p class="landing-note" role="alert">
          Online play isn't available in this browser right now, and your latest moves may not have been saved. Offline play still works. {leave("Go Offline")}
        </p>
      ) : account.unreachable ? (
        <p class="landing-note" role="alert">
          Can't reach the server right now. Your games are safe and will be here when you're back. {leave("Play Offline Instead")}
        </p>
      ) : null}
    </>
  );
}
