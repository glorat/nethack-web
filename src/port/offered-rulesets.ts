// Of the rulesets this build supports, which a player may choose for a new game, and which one a new game is on.
// Front end only: nethack-server's copy of rulesets.ts doesn't need these.
import type { Ruleset } from "./rulesets";

export const OFFERED_RULESETS: readonly Ruleset[] = ["nethack-5.0.0", "nethack-5.0.1"];
/** What a new game is on when its address names no ruleset and this device has chosen none still offered. */
export const DEFAULT_RULESET: Ruleset = "nethack-5.0.0";
