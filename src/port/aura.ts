/** What shows over the hero's head while a status lasts: the worst of those that have one. */
export type HeadAura = "asleep" | "stunned" | "confused";
/** The colour the hero turns while a status lasts: the worst of those that have one. */
export type Tint = "stoning" | "slimed" | "sick" | "paralyzed";

export interface HeroAura {
  head: HeadAura | null;
  tint: Tint | null;
  /** Hands glowing, ready to confuse the next monster hit. */
  glow: boolean;
  /** Levitating or flying: a shadow and a glow on the floor below. */
  air: boolean;
}

// worst first: helpless, then staggering, then muddled
const HEAD: [string, HeadAura][] = [
  ["UNCONSC", "asleep"],
  ["SLEEPING", "asleep"],
  ["STUN", "stunned"],
  ["CONF", "confused"],
];
// worst first: the deadly countdowns, quickest first, then helpless
const TINT: [string, Tint][] = [
  ["STONE", "stoning"],
  ["SLIME", "slimed"],
  ["TERMILL", "sick"],
  ["FOODPOIS", "sick"],
  ["PARLYZ", "paralyzed"],
];

/** The aura the hero's conditions, as BL_MASK_ names without the prefix, show; null for none. */
export function heroAura(conditions: string[]): HeroAura | null {
  const has = (c: string) => conditions.includes(c);
  const aura: HeroAura = {
    head: HEAD.find(([c]) => has(c))?.[1] ?? null,
    tint: TINT.find(([c]) => has(c))?.[1] ?? null,
    glow: has("GLOWHANDS"),
    air: has("LEV") || has("FLY"),
  };
  return Object.values(aura).some(Boolean) ? aura : null;
}
