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

/** Who first earned each achievement, as `/v1/firsts.json` gives it: every achievement, most impressive first. */
export interface Firsts {
  /** A hidden one is listed only once someone has earned it. */
  firsts: { id: string; name: string; description: string; group: string; first: { handle: string; game: string; at: number; turn: number } | null }[];
  /** Hidden achievements no one has earned yet. */
  hiddenUnclaimed: number;
}

export async function loadFirsts(): Promise<Firsts> {
  const response = await fetch(`${import.meta.env.BASE_URL}v1/firsts.json`);
  if (!response.ok) throw new Error(`the firsts answered ${response.status}`);
  const found = (await response.json()) as Partial<Firsts>;
  const fits = (f: Firsts["firsts"][number]) =>
    typeof f?.name === "string" && (f.first === null || (typeof f.first?.handle === "string" && typeof f.first.game === "string" && typeof f.first.at === "number" && typeof f.first.turn === "number"));
  if (!Array.isArray(found.firsts) || typeof found.hiddenUnclaimed !== "number" || !found.firsts.every(fits)) throw new Error("the firsts answered without a list");
  return found as Firsts;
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

export type LiveState = "playing" | "idle" | "away";
export const LIVE_STATES: readonly LiveState[] = ["playing", "idle", "away"];

/** A game in progress, as `/v1/live.json` gives it. */
export interface LiveGame {
  /** Null for a player without a handle. */
  handle: string | null;
  state: LiveState;
  startedAt: number;
  /** When the server last saw a move of it, up to `resolutionMs` late. */
  lastSeenAt: number;
}

/** The online games in progress. Fields the server adds later are left as they come. */
export interface Live {
  /** When the server worked this out, by its clock. */
  at: number;
  resolutionMs: number;
  /** Every game in progress, the listed ones and the rest. */
  counts: Record<LiveState, number>;
  players: number;
  /** The most recently seen first. */
  games: LiveGame[];
}

export async function loadLive(): Promise<Live> {
  const response = await fetch(`${import.meta.env.BASE_URL}v1/live.json`);
  if (!response.ok) throw new Error(`the games in progress answered ${response.status}`);
  const found = (await response.json()) as Partial<Live>;
  const fits = (g: LiveGame) => (g?.handle === null || typeof g?.handle === "string") && LIVE_STATES.includes(g.state) && typeof g.startedAt === "number" && typeof g.lastSeenAt === "number";
  if (
    typeof found.at !== "number" ||
    typeof found.resolutionMs !== "number" ||
    typeof found.players !== "number" ||
    !LIVE_STATES.every((s) => typeof found.counts?.[s] === "number") ||
    !Array.isArray(found.games) ||
    !found.games.every(fits)
  )
    throw new Error("the games in progress answered without a list");
  return found as Live;
}
