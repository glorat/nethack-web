// Stands in for src/port/rulesets.ts and src/port/offered-rulesets.ts with rulesets of the tests' own, all told apart:
// the legacy one, the default for a new game (neither the first nor the last offered), and the newest, supported but
// not offered. So a test can tell which the code chose, whatever the build supports, offers and starts new games on.
export const RULESETS = ["nethack-5.0.0", "nethack-6.0.0", "nethack-7.0.0", "nethack-8.0.0"] as const;
export const LEGACY_RULESET = "nethack-5.0.0";
export const NEWEST_RULESET = "nethack-8.0.0";
export const RULESET_ID = /^[a-z][a-z0-9]*-\d+\.\d+\.\d+$/;
export const isRuleset = (s: string) => (RULESETS as readonly string[]).includes(s);
export const OFFERED_RULESETS = ["nethack-5.0.0", "nethack-6.0.0", "nethack-7.0.0"];
export const DEFAULT_RULESET = "nethack-6.0.0";
