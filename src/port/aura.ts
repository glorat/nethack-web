/** What shows over the hero's head while a status lasts: the worst of those that have one. */
export type HeadAura = "asleep" | "stunned" | "confused";
/** How the hero's own picture changes while a status lasts: the worse of the two. */
export type PictureAura = "stoning" | "paralyzed";

export interface HeroAura {
  head: HeadAura | null;
  picture: PictureAura | null;
  /** Hands glowing, ready to confuse the next monster hit. */
  glow: boolean;
  /** Levitating or flying: air stirring under the feet. */
  air: boolean;
  /** Turning into green slime: slime dripping off. */
  slime: boolean;
  /** Ill or food poisoned: bubbles rising. */
  sick: boolean;
}

// worst first: helpless, then staggering, then muddled
const HEAD: [string, HeadAura][] = [
  ["UNCONSC", "asleep"],
  ["SLEEPING", "asleep"],
  ["STUN", "stunned"],
  ["CONF", "confused"],
];
const PICTURE: [string, PictureAura][] = [
  ["STONE", "stoning"],
  ["PARLYZ", "paralyzed"],
];

/** The aura the hero's conditions, as BL_MASK_ names without the prefix, show; null for none. */
export function heroAura(conditions: string[]): HeroAura | null {
  const has = (c: string) => conditions.includes(c);
  const aura: HeroAura = {
    head: HEAD.find(([c]) => has(c))?.[1] ?? null,
    picture: PICTURE.find(([c]) => has(c))?.[1] ?? null,
    glow: has("GLOWHANDS"),
    air: has("LEV") || has("FLY"),
    slime: has("SLIME"),
    sick: has("TERMILL") || has("FOODPOIS"),
  };
  return Object.values(aura).some(Boolean) ? aura : null;
}
