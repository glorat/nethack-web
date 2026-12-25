// Which ruleset a new game is played on, and where each ruleset's games are kept in this browser.
import { DEFAULT_RULESET, OFFERED_RULESETS } from "./offered-rulesets";
import { isRuleset, LEGACY_RULESET, type Ruleset } from "./rulesets";

const CHOICE_KEY = "nethack-web.ruleset";

/** Whether there's a choice to offer; with one ruleset offered, none is ever named to the player. */
export const rulesetsShown = OFFERED_RULESETS.length > 1;

export const isOffered = (s: string): s is Ruleset => (OFFERED_RULESETS as readonly string[]).includes(s);

/** A ruleset as the player knows it, such as "NetHack 5.0.1". */
export const rulesetLabel = (ruleset: string): string => ruleset.replace(/^nethack-/, "NetHack ");

/** A key or name for one ruleset's copy of something: LEGACY_RULESET's is the one kept from before there were others. */
export const rulesetKey = (key: string, ruleset: string): string => (ruleset === LEGACY_RULESET ? key : `${key}@${ruleset}`);

/** The IndexedDB database holding a ruleset's /save. */
export const saveDatabase = (ruleset: string): string => rulesetKey("/save", ruleset);

/** The ruleset a new game is played on: the one last chosen on this device while it's still offered, or the default. */
export function chosenRuleset(): Ruleset {
  try {
    const chosen = localStorage.getItem(CHOICE_KEY);
    return chosen !== null && isOffered(chosen) ? chosen : DEFAULT_RULESET;
  } catch {
    return DEFAULT_RULESET;
  }
}

export function chooseRuleset(ruleset: Ruleset): void {
  try {
    localStorage.setItem(CHOICE_KEY, ruleset);
  } catch {}
}

/**
 * The ruleset a play address asks for, which may be any this build can play, offered or not; or the device's choice if
 * it names none; null if it names one this build can't play.
 */
export function askedRuleset(search: string): Ruleset | null {
  const asked = new URLSearchParams(search).get("ruleset");
  if (asked === null) return chosenRuleset();
  return isRuleset(asked) ? asked : null;
}
