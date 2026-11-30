// The server's public answers, which the site's Pages Functions keep under /v1/: the same for everyone, and cached.

import { boardFile, type Period } from "../../port/high-scores";
import type { LeaderboardEntry } from "../results";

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
