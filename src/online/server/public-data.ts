// The server's public answers, which the site's Pages Functions keep under /v1/: the same for everyone, and cached.

import { boardFile, type Period } from "../../port/high-scores";
import type { GameResult, LeaderboardEntry } from "../results";

/** A game on a public board, as for anyone: whose it is isn't known from it, only its player's handle. */
export type BoardEntry = Omit<LeaderboardEntry, "yours">;

/** A period's high scores, best first. */
export async function loadBoard(period: Period): Promise<BoardEntry[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}v1/${boardFile(period)}`);
  if (!response.ok) throw new Error(`the ${period} high scores answered ${response.status}`);
  const { entries } = (await response.json()) as { entries?: unknown };
  if (!Array.isArray(entries)) throw new Error(`the ${period} high scores answered without a list`);
  return entries as BoardEntry[];
}

/** A player's public record, as `/v1/players/{handle}.json` gives it. */
export interface PlayerRecord {
  handle: string;
  games: number;
  ascensions: number;
  /** When their first scored game ended; missing with none. */
  since?: number;
  /** Every scored game as [when it ended, points], oldest first. */
  progress: [number, number][];
  /** Their best games, best first. */
  top: { game?: string; endedAt?: number; result: GameResult }[];
  /** What they've earned, in the order they earned it. */
  achievements: { id: string; name: string; description: string; group: string; at: number; game: string; turn: number }[];
}

/** A player's record, or null for a handle no one holds. */
export async function loadPlayer(handle: string): Promise<PlayerRecord | null> {
  const response = await fetch(`${import.meta.env.BASE_URL}v1/players/${encodeURIComponent(handle)}.json`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${handle}'s record answered ${response.status}`);
  const record = (await response.json()) as Partial<PlayerRecord>;
  if (typeof record.handle !== "string" || !Array.isArray(record.progress) || !Array.isArray(record.top) || !Array.isArray(record.achievements))
    throw new Error(`${handle}'s record answered without one`);
  return record as PlayerRecord;
}
