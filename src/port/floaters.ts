import type { FxEvent } from "./fx";

/** A number or word that rises briefly from a map square. */
export interface Floater {
  id: number;
  x: number;
  y: number;
  text: string;
  /** Damage the hero dealt, damage the hero took, or an attack that missed. */
  kind: "dealt" | "taken" | "miss";
  /** How many floaters on the same square came before it in the same update, to set it above them. */
  stack: number;
}

/** The floaters a batch of the core's events shows, numbered on from `firstId`. */
export function floatersFor(events: FxEvent[], firstId: number): Floater[] {
  const floaters: Floater[] = [];
  const onSquare = new Map<number, number>();
  const add = (x: number, y: number, text: string, kind: Floater["kind"]) => {
    const key = y * 1000 + x;
    const stack = onSquare.get(key) ?? 0;
    onSquare.set(key, stack + 1);
    floaters.push({ id: firstId + floaters.length, x, y, text, kind, stack });
  };
  for (const e of events) {
    if (e.kind === "attack" && !e.hit) add(e.x, e.y, "miss", "miss");
    else if (e.kind === "damage") add(e.x, e.y, String(e.amount), e.target === 0 ? "taken" : "dealt");
  }
  return floaters;
}
