import type { Tint } from "../port/aura";

/** A colour blended into a creature's picture, at a strength from 0 to 1. */
export interface SpriteTint {
  color: string;
  blend: GlobalCompositeOperation;
  alpha: number;
}

/** The hero's colour for each status, and while levitating or flying. */
export const TINT_COLORS: Record<Exclude<Tint, "stoning"> | "air", string> = {
  slimed: "#5fe03a",
  sick: "#c9cf3a",
  paralyzed: "#8cc8ff",
  air: "#bfe4ff",
};

const full = (tint: keyof typeof TINT_COLORS, blend: GlobalCompositeOperation): SpriteTint => ({ color: TINT_COLORS[tint], blend, alpha: 1 });

/** The colour at full strength; the hero's aura fades it in and out. */
export const AURA_TINTS: Record<keyof typeof TINT_COLORS, SpriteTint> = {
  slimed: full("slimed", "color"),
  sick: full("sick", "color"),
  paralyzed: full("paralyzed", "color"),
  air: full("air", "soft-light"),
};

/** How strongly the colour shows when it holds still: those that pulse do so round about here. */
export const TINT_STRENGTHS: Record<keyof typeof TINT_COLORS, number> = { slimed: 0.65, sick: 0.65, paralyzed: 0.75, air: 0.7 };

/** The hero lunging or shaking, coloured as it is standing still. */
export const MOTION_TINTS: Record<Tint, SpriteTint> = {
  stoning: { color: "#808080", blend: "saturation", alpha: 1 },
  slimed: { ...AURA_TINTS.slimed, alpha: TINT_STRENGTHS.slimed },
  sick: { ...AURA_TINTS.sick, alpha: TINT_STRENGTHS.sick },
  paralyzed: { ...AURA_TINTS.paralyzed, alpha: TINT_STRENGTHS.paralyzed },
};
