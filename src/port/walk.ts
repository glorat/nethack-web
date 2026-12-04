import type { GameEvent, MapCell } from "../protocol";
import { STEP_MS } from "./slide";
import { COLNO } from "./state";

/** A creature, the hero (mon 0) or a monster, sliding along the squares it stepped through. */
export interface Walk {
  id: number;
  mon: number;
  /** Every square from where it stood to where it is, one step apart. */
  path: { x: number; y: number }[];
  /** Its picture, as its last square shows it. */
  cell: MapCell;
  ms: number;
}

/** A walk being shown, since `at` on the page's clock. */
export interface Walking extends Walk {
  at: number;
}

// a walk quicker than this isn't slid at all
const MIN_WALK_MS = 30;

/**
 * How long a walk of `steps` squares takes: a step's slide each, but no longer than the time since the last walk, so
 * quick steps and the many of a run or travel keep up; 0 for not at all.
 */
export function walkMs(steps: number, sinceLast: number): number {
  const ms = Math.min(STEP_MS * steps, sinceLast);
  return ms < MIN_WALK_MS ? 0 : ms;
}

/**
 * The walks a batch of events shows, numbered on from `firstId`; `map` is the map before the batch. Each creature's
 * moves make one walk, if each was a step on from the last, and the map showed the same creature at its first square
 * before and shows it at its last after, so nothing the hero couldn't see walks. A teleport, or anything else that isn't a
 * step, leaves that creature where it lands.
 */
export function walksFor(events: GameEvent[], map: (MapCell | null)[], firstId: number, sinceLast: number): Walk[] {
  let current = map;
  const chains = new Map<number, { path: { x: number; y: number }[]; first: MapCell | null } | null>();
  for (const event of events) {
    if (event.type === "map") {
      current = current.slice();
      for (const cell of event.cells) current[cell.y * COLNO + cell.x] = cell;
    } else if (event.type === "map_clear") {
      current = current.map(() => null);
      chains.clear();
    } else if (event.type === "fx") {
      for (const e of event.events) {
        if (e.kind !== "move") continue;
        const chain = chains.get(e.mon);
        const step = Math.max(Math.abs(e.x - e.fx), Math.abs(e.y - e.fy)) === 1;
        const last = chain?.path.at(-1);
        if (chain === null || !step || (last && (last.x !== e.fx || last.y !== e.fy))) chains.set(e.mon, null);
        else if (chain) chain.path.push({ x: e.x, y: e.y });
        else chains.set(e.mon, { path: [{ x: e.fx, y: e.fy }, { x: e.x, y: e.y }], first: current[e.fy * COLNO + e.fx] ?? null });
      }
    }
  }
  const walks: Walk[] = [];
  for (const [mon, chain] of chains) {
    if (!chain) continue;
    const end = chain.path.at(-1)!;
    const cell = current[end.y * COLNO + end.x];
    if (!cell?.creature || !chain.first?.creature || cell.glyph !== chain.first.glyph) continue;
    const ms = walkMs(chain.path.length - 1, sinceLast);
    if (ms) walks.push({ id: firstId + walks.length, mon, path: chain.path, cell, ms });
  }
  return walks;
}

/** Where along its path a walk is drawn, `p` of the way through its time, easing to a stop at its end. */
export function walkAt(walk: Walk, p: number): { x: number; y: number } {
  const eased = 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;
  const along = eased * (walk.path.length - 1);
  const i = Math.min(walk.path.length - 2, Math.floor(along));
  const a = walk.path[i]!;
  const b = walk.path[i + 1]!;
  const f = along - i;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}
