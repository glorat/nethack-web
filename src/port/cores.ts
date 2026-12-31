// Where each ruleset's core is served from, and which core plays a recording.
import { rulesetOf } from "./recording";
import { isRuleset, LEGACY_RULESET, type Ruleset } from "./rulesets";

/** A built core's nethack.js and nethack.wasm, by the names it's served under, with their sizes in bytes (0 on the dev server). */
export interface CoreFiles {
  js: { name: string; bytes: number };
  wasm: { name: string; bytes: number };
}

/** The base URL of a ruleset's core files, such as its tiles16.bmp and its hashed nethack.js and nethack.wasm. */
export const coreBase = (ruleset: Ruleset): string => new URL(`${import.meta.env.BASE_URL}cores/${ruleset}/`, location.href).href;

/** The addresses of a ruleset's nethack.js and nethack.wasm, and their sizes. */
export function coreAddresses(ruleset: Ruleset): { js: string; wasm: string; bytes: { js: number; wasm: number } } {
  const { js, wasm } = __CORES__[ruleset];
  const base = coreBase(ruleset);
  return { js: new URL(js.name, base).href, wasm: new URL(wasm.name, base).href, bytes: { js: js.bytes, wasm: wasm.bytes } };
}

/** The options a core's nethack.js needs to find its nethack.wasm, and the tiles beside it. */
export const coreLocation = (ruleset: Ruleset) => ({
  locateFile: (path: string) => (path === "nethack.wasm" ? coreAddresses(ruleset).wasm : new URL(path, coreBase(ruleset)).href),
});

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
