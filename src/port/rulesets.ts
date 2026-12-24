// The rulesets this build can play: each is a core that plays games one way, named `<variant>-<version>`.
// nethack-server copies this file, so it imports nothing.

/** Oldest first. */
export const RULESETS = ["nethack-5.0.0"] as const;
export type Ruleset = (typeof RULESETS)[number];
/** What a recording, game or result that names no ruleset was played on. */
export const LEGACY_RULESET: Ruleset = "nethack-5.0.0";
export const NEWEST_RULESET: Ruleset = RULESETS[RULESETS.length - 1];
export const isRuleset = (s: string): s is Ruleset => (RULESETS as readonly string[]).includes(s);
