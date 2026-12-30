// Where each ruleset's core is served from, and which core plays a recording.
import { rulesetOf } from "./recording";
import { isRuleset, LEGACY_RULESET, type Ruleset } from "./rulesets";

/** The base URL of a ruleset's core files and tiles16.bmp; nothing else builds a core's address. */
export const coreBase = (ruleset: Ruleset): string => new URL(`${import.meta.env.BASE_URL}cores/${ruleset}/`, location.href).href;

/** The addresses of a ruleset's nethack.js and nethack.wasm, which go together, as this page was built with them. */
export function coreFiles(ruleset: Ruleset): { script: string; wasm: string } {
  const base = coreBase(ruleset);
  const { name } = __CORES__[ruleset];
  return { script: new URL(`${name}.js`, base).href, wasm: new URL(`${name}.wasm`, base).href };
}

/** The `locateFile` for a ruleset's core, which asks for its files by their names when built. */
export const locateCoreFile = (ruleset: Ruleset) => (path: string): string => (path === "nethack.wasm" ? coreFiles(ruleset).wasm : new URL(path, coreBase(ruleset)).href);

/**
 * The ruleset whose core replays a recording: the one it names, or LEGACY_RULESET's for one this build lacks or a
 * `ruleset` line the recording can't have, which that core's replay then refuses.
 */
export function coreFor(text: string): Ruleset {
  try {
    const named = rulesetOf(text);
    return isRuleset(named) ? named : LEGACY_RULESET;
  } catch {
    return LEGACY_RULESET;
  }
}
