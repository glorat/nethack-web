/** Each ruleset's core: its NetHack version ("5.0.0") and short commit, from its sources at build time. */
declare const __CORES__: Record<import("./port/rulesets").Ruleset, { version: string; commit: string }>;
declare const __GUIDEBOOK_CHARACTERS__: [string, string][];

declare module "*/whats-new.yaml" {
  /** Newest first. */
  const news: { date: string; changes: string[] }[];
  export default news;
}
