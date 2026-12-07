// How the games in progress read: playing, idle or away, when each was started and last seen, and how many there are.

import type { Live, LiveGame } from "./server/public-data";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type LiveState = "playing" | "idle" | "away";
export const LIVE_STATES: readonly LiveState[] = ["playing", "idle", "away"];

/** Playing within 10 minutes of a move, idle within the hour, then away. */
export function stateOf(game: LiveGame, live: Live): LiveState {
  const since = live.at - game.lastSeenAt;
  return since < 10 * MINUTE ? "playing" : since < HOUR ? "idle" : "away";
}

export function countsOf(live: Live): Record<LiveState, number> {
  const counts = { playing: 0, idle: 0, away: 0 };
  for (const g of live.games) counts[stateOf(g, live)]++;
  return counts;
}

/** How long ago, roughly, from the server's clock rather than the device's. */
export function ago(ms: number): string {
  if (ms < MINUTE) return "just now";
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} min ago`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h ago`;
  const days = Math.floor(ms / DAY);
  return days === 1 ? "a day ago" : `${days} days ago`;
}

/** When a game was last seen, no more exactly than the server knows it. */
export const lastSeen = (game: LiveGame, live: Live) => (live.at - game.lastSeenAt < live.resolutionMs ? "a few min ago" : ago(live.at - game.lastSeenAt));

export const started = (game: LiveGame, live: Live) => ago(live.at - game.startedAt);

/** The counts as a line: "3 playing · 2 idle · 7 away", or "No one's playing right now" and any idle or away. */
export function countsLine(live: Live): string {
  const counts = countsOf(live);
  const parts = [counts.playing && `${counts.playing.toLocaleString()} playing`, counts.idle && `${counts.idle.toLocaleString()} idle`, counts.away && `${counts.away.toLocaleString()} away`].filter(Boolean);
  if (!counts.playing) parts.unshift("No one's playing right now");
  return parts.join(" · ");
}
