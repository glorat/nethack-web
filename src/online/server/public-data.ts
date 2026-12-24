// The server's public answers, which the site's Pages Functions keep under /v1/: the same for everyone, and cached.

import { boardFile, type Period } from "../../port/high-scores";
import { LEGACY_RULESET } from "../../port/rulesets";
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

/** The games finished most recently, newest first, bots' included. */
export interface Recent {
  /** When the server worked this out, by its clock, which is what how long ago a game ended is counted from. */
  at: number;
  entries: BoardEntry[];
}

export async function loadRecent(): Promise<Recent> {
  const response = await fetch(`${import.meta.env.BASE_URL}v1/recent.json`);
  if (!response.ok) throw new Error(`the recent games answered ${response.status}`);
  const found = (await response.json()) as Partial<Recent>;
  if (typeof found.at !== "number" || !Array.isArray(found.entries)) throw new Error("the recent games answered without a list");
  return found as Recent;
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

/** A game in progress, as `/v1/live.json` gives it. */
export interface LiveGame {
  game: string;
  /** Null for a player without a handle. */
  handle: string | null;
  startedAt: number;
  /** When the server last saw a move of it, up to `resolutionMs` late. */
  lastSeenAt: number;
}

/** The online games in progress. Fields the server adds later are left as they come. */
export interface Live {
  /** When the server worked this out, by its clock. */
  at: number;
  resolutionMs: number;
  /** The most recently seen first. */
  games: LiveGame[];
}

export async function loadLive(): Promise<Live> {
  const response = await fetch(`${import.meta.env.BASE_URL}v1/live.json`);
  if (!response.ok) throw new Error(`the games in progress answered ${response.status}`);
  const found = (await response.json()) as Partial<Live>;
  const fits = (g: LiveGame) => typeof g?.game === "string" && (g.handle === null || typeof g.handle === "string") && typeof g.startedAt === "number" && typeof g.lastSeenAt === "number";
  if (
    typeof found.at !== "number" ||
    typeof found.resolutionMs !== "number" ||
    !Array.isArray(found.games) ||
    !found.games.every(fits)
  )
    throw new Error("the games in progress answered without a list");
  return found as Live;
}

/** A game's recording as the server has it, for watching it, live or finished. */
export interface ArchivedRecording {
  /** The player's uid, under which the game's batches are. */
  uid: string;
  /** What the game is played on, which this build may not have. */
  ruleset: string;
  /** Too long for the server to give, so there's no recording. */
  overBudget: boolean;
  /** Empty for a game whose player hasn't written any of it yet. */
  text: string;
}

/** Null if there's no such game. */
export async function loadRecording(game: string): Promise<ArchivedRecording | null> {
  const response = await fetch(`${import.meta.env.BASE_URL}v1/games/${encodeURIComponent(game)}/recording.txt`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`the game's recording answered ${response.status}`);
  const all = await response.text();
  const end = all.indexOf("\n");
  const head = JSON.parse(end < 0 ? all : all.slice(0, end)) as { uid?: unknown; ruleset?: unknown; overBudget?: unknown };
  if (typeof head.uid !== "string") throw new Error("the game's recording came without its player");
  // servers from before rulesets name none, and play every game on LEGACY_RULESET
  const ruleset = head.ruleset ?? LEGACY_RULESET;
  if (typeof ruleset !== "string") throw new Error("the game's recording came with a ruleset that isn't one");
  return { uid: head.uid, ruleset, overBudget: head.overBudget === true, text: end < 0 ? "" : all.slice(end + 1) };
}
