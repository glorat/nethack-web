// How the games in progress read: when each was started and last seen, and how many there are.

import type { Live, LiveGame } from "./server/public-data";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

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
export function countsLine({ counts }: Live): string {
  const parts = [counts.playing && `${counts.playing.toLocaleString()} playing`, counts.idle && `${counts.idle.toLocaleString()} idle`, counts.away && `${counts.away.toLocaleString()} away`].filter(Boolean);
  if (!counts.playing) parts.unshift("No one's playing right now");
  return parts.join(" · ");
}
