/** Each ruleset's core: its NetHack version ("5.0.0") and short commit, from its sources at build time, and the name its nethack.js and nethack.wasm are served by. */
declare const __CORES__: Record<import("./port/rulesets").Ruleset, { version: string; commit: string; name: string }>;
declare const __GUIDEBOOK_CHARACTERS__: [string, string][];
/** The cache the service worker keeps files in from one version to the next. */
declare const __KEPT_CACHE__: string;

declare module "*/whats-new.yaml" {
  /** Newest first. */
  const news: { date: string; changes: string[] }[];
  export default news;
}
