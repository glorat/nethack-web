// What the landing page offers to carry on with. Only ever a hint: the game page finds out for itself what there is to play.
import { rulesetKey } from "../port/ruleset-choice";
import { RULESETS, type Ruleset } from "../port/rulesets";

const OFFLINE_KEY = "nethack-web.offlineGames";

function offlineGames(ruleset: Ruleset): string[] {
  try {
    const names: unknown = JSON.parse(localStorage.getItem(rulesetKey(OFFLINE_KEY, ruleset)) ?? "[]");
    return Array.isArray(names) ? names.filter((n): n is string => typeof n === "string") : [];
  } catch {
    return [];
  }
}

function keepOfflineGames(ruleset: Ruleset, names: string[]): void {
  try {
    localStorage.setItem(rulesetKey(OFFLINE_KEY, ruleset), JSON.stringify(names));
  } catch {}
}

/** The ruleset of the character's unfinished game, or null if there's none. */
export const offlineGameUnder = (name: string): Ruleset | null => RULESETS.find((r) => offlineGames(r).includes(name)) ?? null;

/** The rulesets of every unfinished game here. */
export const offlineRulesetsInProgress = (): Ruleset[] => RULESETS.filter((r) => offlineGames(r).length > 0);

export function offlineGameStarted(name: string, ruleset: Ruleset): void {
  if (!offlineGames(ruleset).includes(name)) keepOfflineGames(ruleset, [...offlineGames(ruleset), name]);
}

export function offlineGameEnded(name: string, ruleset: Ruleset): void {
  keepOfflineGames(ruleset, offlineGames(ruleset).filter((n) => n !== name));
}
