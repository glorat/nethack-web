import type { StatusValue } from "../protocol";
import { conditionLabel, conditionSeverity, encumbranceSeverity, hungerSeverity, type Severity } from "./badges";
import type { FxEvent } from "./fx";

/** A word or number that rises briefly from above a map square. */
export interface Floater {
  id: number;
  x: number;
  y: number;
  text: string;
  /** A monster hurt, damage the hero took, an attack that missed, a status the hero gained or lost, or experience gained. */
  kind: "hit" | "taken" | "miss" | "status" | "ended" | "xp";
  /** For a status gained: how bad it is, as its badge shows. */
  severity?: Severity;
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

type Add = (x: number, y: number, text: string, kind: Floater["kind"], severity?: Severity) => void;

/** Builds floaters numbered on from `firstId`, each above any that have just risen from its square among `live` and those before it. */
function floaterMaker(firstId: number, live: Floater[], now: number, random: () => number): { floaters: Floater[]; add: Add } {
  const floaters: Floater[] = [];
  const add: Add = (x, y, text, kind, severity) => {
    // column 0 is never drawn, and a monster that has left the level is reported there
    if (x < 1) return;
    const below = [...live, ...floaters].filter((f) => f.x === x && f.y === y && now - f.born < STACK_MS);
    const stack = Math.min(MAX_STACK, Math.max(-1, ...below.map((f) => f.stack)) + 1);
    floaters.push({ id: firstId + floaters.length, x, y, text, kind, ...(severity && { severity }), stack, shift: (random() * 2 - 1) * MAX_SHIFT, born: now });
  };
  return { floaters, add };
}

/**
 * The floaters a batch of the core's events shows, numbered on from `firstId`. `live` are those still showing, so a
 * new one goes above any that have just risen from its square. `random` gives a number in [0, 1).
 */
export function floatersFor(events: FxEvent[], firstId: number, live: Floater[], now: number, random: () => number): Floater[] {
  const { floaters, add } = floaterMaker(firstId, live, now, random);
  for (const e of events) {
    if (e.kind === "attack" && !e.hit && e.seen) add(e.x, e.y, "miss", "miss");
    // the core shows the hero's own damage (option showdamage), never a monster's, which would give away what
    // identifying things finds out, such as a weapon's enchantment
    else if (e.kind === "damage" && e.seen) add(e.x, e.y, e.target === 0 ? String(e.amount) : "hit", e.target === 0 ? "taken" : "hit");
  }
  return floaters;
}

export interface StatusFloaterKinds {
  statuses: boolean;
  xp: boolean;
}

/**
 * The floaters a change in the hero's status line shows over the hero at `at`: each condition, hunger or encumbrance
 * gained or lost, and experience gained. Nothing while there was no status before, as when a game starts.
 */
export function statusFloaters(
  before: Record<string, StatusValue>,
  after: Record<string, StatusValue>,
  at: { x: number; y: number },
  show: StatusFloaterKinds,
  firstId: number,
  live: Floater[],
  now: number,
  random: () => number,
): Floater[] {
  const { floaters, add } = floaterMaker(firstId, live, now, random);
  if (!before.BL_TITLE || !after.BL_TITLE) return floaters;
  if (show.xp) {
    const gained = Number(after.BL_EXP?.text) - Number(before.BL_EXP?.text);
    if (gained > 0) add(at.x, at.y, `+${gained} XP`, "xp");
  }
  if (!show.statuses) return floaters;
  // hunger and encumbrance hold one state at a time, and a new one says enough about the old
  const single = (field: string, severity: (text: string) => Severity) => {
    const was = before[field]?.text.trim() ?? "";
    const is = after[field]?.text.trim() ?? "";
    if (is === was) return;
    if (is) add(at.x, at.y, is, "status", severity(is));
    else add(at.x, at.y, `\u2212${was}`, "ended");
  };
  single("BL_HUNGER", hungerSeverity);
  single("BL_CAP", encumbranceSeverity);
  const conditions = (s: Record<string, StatusValue>) => (s.BL_CONDITION?.text ?? "").split(" ").filter(Boolean);
  const had = conditions(before);
  const has = conditions(after);
  for (const c of has) if (!had.includes(c)) add(at.x, at.y, conditionLabel(c), "status", conditionSeverity(c));
  for (const c of had) if (!has.includes(c)) add(at.x, at.y, `\u2212${conditionLabel(c)}`, "ended");
  return floaters;
}

/**
 * Where the hero's status floaters count from: the status at the last point they floated up, or one given back
 * rather than seen happening. Changes in between float up together, as where they ended up.
 */
export class StatusFloats {
  private from: Record<string, StatusValue> | null = null;

  /** A status given back, as a game comes back or a replay jumps: later changes count from it. */
  seen(status: Record<string, StatusValue>): void {
    this.from = status;
  }

  /** The status to float the changes up from, to `status`; null before there was one. */
  float(status: Record<string, StatusValue>): Record<string, StatusValue> | null {
    const from = this.from;
    this.from = status;
    return from;
  }
}
