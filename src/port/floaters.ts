import type { FxEvent } from "./fx";

/** A word or number that rises briefly from above a map square. */
export interface Floater {
  id: number;
  x: number;
  y: number;
  text: string;
  /** A monster hurt, damage the hero took, or an attack that missed. */
  kind: "hit" | "taken" | "miss";
  /** Steps above the square, so as not to cover one that rose from it just before. */
  stack: number;
  /** Sideways, in squares, so repeats don't sit exactly on top of one another. */
  shift: number;
  /** When it appeared, in milliseconds. */
  born: number;
}

// a floater younger than this on the same square puts the next one above it
const STACK_MS = 400;
const MAX_STACK = 4;
const MAX_SHIFT = 0.3;

/**
 * The floaters a batch of the core's events shows, numbered on from `firstId`. `live` are those still showing, so a
 * new one goes above any that have just risen from its square. `random` gives a number in [0, 1).
 */
export function floatersFor(events: FxEvent[], firstId: number, live: Floater[], now: number, random: () => number): Floater[] {
  const floaters: Floater[] = [];
  const add = (x: number, y: number, text: string, kind: Floater["kind"]) => {
    // column 0 is never drawn, and a monster that has left the level is reported there
    if (x < 1) return;
    const below = [...live, ...floaters].filter((f) => f.x === x && f.y === y && now - f.born < STACK_MS);
    const stack = Math.min(MAX_STACK, Math.max(-1, ...below.map((f) => f.stack)) + 1);
    floaters.push({ id: firstId + floaters.length, x, y, text, kind, stack, shift: (random() * 2 - 1) * MAX_SHIFT, born: now });
  };
  for (const e of events) {
    if (e.kind === "attack" && !e.hit && e.seen) add(e.x, e.y, "miss", "miss");
    // the core shows the hero's own damage (option showdamage), never a monster's, which would give away what
    // identifying things finds out, such as a weapon's enchantment
    else if (e.kind === "damage" && e.seen) add(e.x, e.y, e.target === 0 ? String(e.amount) : "hit", e.target === 0 ? "taken" : "hit");
  }
  return floaters;
}
