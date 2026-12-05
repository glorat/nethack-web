// The note a player whose games show as Anonymous gets during a game that would make this month's high scores, offering
// to put their handle on it: not signed in, or signed in without a handle.
import type { Profile } from "./account";

/** How many of the month's high scores count. */
export const NOTE_PLACES = 10;
/** The least score the note is shown for, so a month's short list in its first days doesn't put it in every game. */
export const NOTE_FROM = 1000;

/** What the status line shows that the score is mostly made of, in numbers: experience points, and the depth of the level. */
export interface ScoreSigns {
  exp: number;
  depth: number;
}

/** The experience points and depth the status line shows, where it shows them as numbers. */
export function scoreSigns(status: Record<string, { text: string }>): Partial<ScoreSigns> {
  const exp = /^\d+$/.exec(status.BL_EXP?.text?.trim() ?? "");
  const depth = /^Dlvl:(\d+)$/.exec(status.BL_LEVELDESC?.text?.trim() ?? "");
  return { ...(exp ? { exp: Number(exp[0]) } : {}), ...(depth ? { depth: Number(depth[1]) } : {}) };
}

/**
 * Roughly the game's score so far, from the most experience points and the deepest level the game has shown: the
 * core counts 4 points for each experience point, and more for each level below the first. Gold is left out, as the
 * score counts only gold gained, and some roles start with plenty.
 */
export function estimateScore({ exp, depth }: ScoreSigns): number {
  return 4 * exp + 50 * (depth - 1) + (depth > 20 ? 1000 * Math.min(10, depth - 20) : 0);
}

/** Where a game with these points would come among a board's points, as 1 for the top; a tie goes below. */
export const placeOn = (points: number, board: readonly number[]): number => board.filter((p) => p >= points).length + 1;

/** The place a game's score so far would take on this month's high scores, if that's due the note; null if not. */
export function notePlace(score: number, board: readonly number[], profile: Profile, from = NOTE_FROM): number | null {
  if ((profile.signedIn && profile.handle) || score < from) return null;
  const place = placeOn(score, board);
  return place <= NOTE_PLACES ? place : null;
}

const ORDINALS = new Intl.PluralRules("en", { type: "ordinal" });
const SUFFIX: Record<string, string> = { one: "st", two: "nd", few: "rd", other: "th" };

/** "1st", "2nd", "3rd", "4th", "11th"… */
export const ordinal = (n: number): string => `${n}${SUFFIX[ORDINALS.select(n)] ?? "th"}`;

/** What became of the note in one game: shown until answered, or put away with Not Now. */
export type NoteState = { game: string; state: "shown" | "dismissed" };

export function parseNoteState(text: string | null): NoteState | null {
  try {
    const found = JSON.parse(text ?? "null") as Partial<NoteState> | null;
    if (found && typeof found.game === "string" && (found.state === "shown" || found.state === "dismissed")) return { game: found.game, state: found.state };
  } catch {}
  return null;
}
