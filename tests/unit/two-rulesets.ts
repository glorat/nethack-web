// Stands in for src/port/rulesets.ts with two rulesets, so a test can tell which one the code chose, whatever the build offers.
export const RULESETS = ["nethack-5.0.0", "nethack-8.0.0"] as const;
export const LEGACY_RULESET = "nethack-5.0.0";
export const NEWEST_RULESET = "nethack-8.0.0";
export const RULESET_ID = /^[a-z][a-z0-9]*-\d+\.\d+\.\d+$/;
export const isRuleset = (s: string) => (RULESETS as readonly string[]).includes(s);
