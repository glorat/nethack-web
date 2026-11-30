// What a player sees while a game comes back by replay.
import type { ComingBack } from "../protocol";

/** How much of the way back it has come, from 0 to 100. */
export function comingBackShare(p: ComingBack): number {
  return p.lastTurn > 0 ? Math.min(100, Math.round((100 * p.turn) / p.lastTurn)) : 0;
}

export function comingBackTurn(p: ComingBack): string {
  return `Turn ${p.turn.toLocaleString()} of ${p.lastTurn.toLocaleString()}`;
}

/** For a game left by closing the page, the quicker way back; none for one that was saved, as there's nothing better to do. */
export function comingBackHint(p: ComingBack, online: boolean): string | null {
  if (p.saved) return null;
  return `Leave with Save & Quit (S) next time, and your game comes back sooner${online ? " on this device" : ""}.`;
}
