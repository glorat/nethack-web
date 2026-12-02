import type { GameEvent, MapCell } from "../protocol";
import type { FxEvent } from "./fx";
import { COLNO } from "./state";

/** A creature's picture lunging at what it attacks, or shaking as it's hurt. */
export interface Motion {
  id: number;
  x: number;
  y: number;
  kind: "lunge" | "shake";
  /** Toward the target for a lunge; away from the creature that lunged in, if one did, for a shake. */
  dx: number;
  dy: number;
  /** For a lunge, whether it hit, which reaches further. */
  hit: boolean;
  /** Milliseconds after the batch arrives that it starts. */
  delay: number;
  cell: MapCell;
}

export const LUNGE_MS = 150;
export const SHAKE_MS = 220;
// successive lunges in one turn play one after another
const LUNGE_GAP = 110;
// a lunge is at its furthest this far in, where a blow lands
const LUNGE_PEAK = 0.4;
// lunges further behind than this are dropped, so a long fight or a fast replay doesn't leave them playing on after
const LUNGE_LAG = 3 * LUNGE_GAP;

/**
 * The motions a batch of events shows, numbered on from `firstId`; `map` is the map before the batch. Only a picture of
 * a creature drawn on its square moves, as the map shows it once that screen update's changes have come, so nothing
 * the hero couldn't see moves, and a creature that has taken the square since doesn't; nor does one lunge at a target
 * the hero couldn't see. Lunges start no sooner than `queued` ms from now, when the last ones end.
 */
export function motionsFor(events: GameEvent[], map: (MapCell | null)[], firstId: number, queued = 0): Motion[] {
  const motions: Motion[] = [];
  let current = map;
  let next = Math.max(0, queued);
  // a screen update's events come before its map changes: each square as it was then, to look at once they've come
  let pending: { e: FxEvent; before: (MapCell | null)[] }[] = [];
  // the creature there once the update's changes have come, if it's the one that was there or there was none
  const creatureAt = (before: (MapCell | null)[], x: number, y: number) => {
    const was = before[y * COLNO + x];
    const now = current[y * COLNO + x];
    return now?.creature && (!was?.creature || was.glyph === now.glyph) ? now : null;
  };
  const settle = () => {
    for (const { e, before } of pending) {
      if (e.kind === "attack") {
        const dx = e.x - e.ax;
        const dy = e.y - e.ay;
        if (!e.seen || e.ranged || e.ax < 1 || (!dx && !dy) || Math.abs(dx) > 1 || Math.abs(dy) > 1) continue;
        const cell = next <= LUNGE_LAG ? creatureAt(before, e.ax, e.ay) : null;
        if (!cell) continue;
        motions.push({ id: firstId + motions.length, x: e.ax, y: e.ay, kind: "lunge", dx, dy, hit: e.hit, delay: next, cell });
        next += LUNGE_GAP;
      } else if (e.kind === "damage" && e.seen) {
        const cell = creatureAt(before, e.x, e.y);
        if (!cell) continue;
        const lunge = [...motions].reverse().find((m) => m.kind === "lunge" && m.x + m.dx === e.x && m.y + m.dy === e.y);
        motions.push({
          id: firstId + motions.length,
          x: e.x,
          y: e.y,
          kind: "shake",
          dx: lunge?.dx ?? 0,
          dy: lunge?.dy ?? 0,
          hit: true,
          delay: lunge ? lunge.delay + LUNGE_MS * LUNGE_PEAK : 0,
          cell,
        });
      }
    }
    pending = [];
  };
  for (const event of events) {
    if (event.type === "map") {
      current = current.slice();
      for (const cell of event.cells) current[cell.y * COLNO + cell.x] = cell;
    } else if (event.type === "map_clear") {
      current = current.map(() => null);
      // on another level, or seen afresh: what moved before is gone
      pending = [];
      motions.length = 0;
      next = 0;
    } else if (event.type === "fx") {
      // the last screen update's map changes have all come by now
      settle();
      for (const e of event.events) pending.push({ e, before: current });
    }
  }
  settle();
  return sequenced(motions);
}

/** One square moves one way at a time: a later motion there waits for the one before to end. */
function sequenced(motions: Motion[]): Motion[] {
  const free = new Map<number, number>();
  return motions.map((m) => {
    const at = m.y * COLNO + m.x;
    const delay = Math.max(m.delay, free.get(at) ?? 0);
    free.set(at, delay + (m.kind === "lunge" ? LUNGE_MS : SHAKE_MS));
    return delay === m.delay ? m : { ...m, delay };
  });
}
