// Which ruleset a new game is played on, and where each ruleset's games are kept in this browser.
import { isRuleset, LEGACY_RULESET, NEWEST_RULESET, RULESETS, type Ruleset } from "./rulesets";

const CHOICE_KEY = "nethack-web.ruleset";

/** Whether there's a choice to offer; with one ruleset, none is ever named to the player. */
export const rulesetsShown = (RULESETS as readonly Ruleset[]).length > 1;

/** A ruleset as the player knows it, such as "NetHack 5.0.1". */
export const rulesetLabel = (ruleset: string): string => ruleset.replace(/^nethack-/, "NetHack ");

/** A key or name for one ruleset's copy of something: LEGACY_RULESET's is the one kept from before there were others. */
export const rulesetKey = (key: string, ruleset: string): string => (ruleset === LEGACY_RULESET ? key : `${key}@${ruleset}`);

/** The IndexedDB database holding a ruleset's /save. */
export const saveDatabase = (ruleset: string): string => rulesetKey("/save", ruleset);

/** The ruleset a new game is played on: the one last chosen on this device, or the newest. */
export function chosenRuleset(): Ruleset {
  try {
    const chosen = localStorage.getItem(CHOICE_KEY);
    return chosen !== null && isRuleset(chosen) ? chosen : NEWEST_RULESET;
  } catch {
    return NEWEST_RULESET;
  }
}

export function chooseRuleset(ruleset: Ruleset): void {
  try {
    localStorage.setItem(CHOICE_KEY, ruleset);
  } catch {}
}

/** The ruleset a play address asks for, or the device's choice if it names none; null if it names one this build can't play. */
export function askedRuleset(search: string): Ruleset | null {
  const asked = new URLSearchParams(search).get("ruleset");
  if (asked === null) return chosenRuleset();
  return isRuleset(asked) ? asked : null;
}
