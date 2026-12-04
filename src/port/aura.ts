/** What shows over the hero's head while a status lasts: the worst of those that have one. */
export type HeadAura = "asleep" | "stunned" | "confused";

export interface HeroAura {
  head: HeadAura | null;
  /** Hands glowing, ready to confuse the next monster hit. */
  glow: boolean;
}

// worst first: helpless, then staggering, then muddled
const HEAD: [string, HeadAura][] = [
  ["UNCONSC", "asleep"],
  ["SLEEPING", "asleep"],
  ["STUN", "stunned"],
  ["CONF", "confused"],
];

/** The aura the hero's conditions, as BL_MASK_ names without the prefix, show; null for none. */
export function heroAura(conditions: string[]): HeroAura | null {
  const head = HEAD.find(([c]) => conditions.includes(c))?.[1] ?? null;
  const glow = conditions.includes("GLOWHANDS");
  return head || glow ? { head, glow } : null;
}
