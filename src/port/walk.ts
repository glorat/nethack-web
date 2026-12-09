import type { GameEvent, MapCell } from "../protocol";
import { STEP_MS } from "./slide";
import { COLNO } from "./state";

type At = { x: number; y: number };
/** A cubic Bézier pace, as CSS's `cubic-bezier()` takes it. */
type Ease = readonly [number, number, number, number];

/** A creature, the hero (mon 0) or a monster, sliding along the squares it stepped through. */
export interface Walk {
  mon: number;
  /**
   * Every square from where it stood to where it is, one step apart; or, carrying on from a walk not yet ended, from
   * where that one had got to.
   */
  path: At[];
  /** Its picture, as its last square shows it. */
  cell: MapCell;
  ms: number;
  /** Its pace over its whole path. */
  ease: Ease;
}

// a walk quicker than this isn't slid at all
const MIN_WALK_MS = 30;

/** A cubic ease-out: from a standing start, easing to a stop at its end. */
export const WALK_EASE: Ease = [0.33, 1, 0.68, 1];

// a walk carrying on from another lasts up to twice the time between them, so it is still going when the next comes
const CARRY_MAX_MS = 1.5 * STEP_MS;

/**
 * How long a walk of `steps` squares takes: a step's slide each, but no longer than the time since the last walk, so
 * quick steps and the many of a run or travel keep up; 0 for not at all.
 */
export function walkMs(steps: number, sinceLast: number): number {
  const ms = Math.min(STEP_MS * steps, sinceLast);
  return ms < MIN_WALK_MS ? 0 : ms;
}

/**
 * The walks a batch of events shows; `map` is the map before the batch, and `sinceLast` the time since a creature last
 * walked. Each creature is known by the core's number
 * for it, not by its picture, so two that swap places each walk. A creature's moves make one walk if each was a step on
 * from the last, the hero could spot it before each, and it was the last to step onto the square it ends on, which the
 * map shows a creature on after the batch, so nothing the hero couldn't see walks. A teleport, or anything else that
 * isn't a step, leaves that creature where it lands.
 */
export function walksFor(events: GameEvent[], map: (MapCell | null)[], sinceLast: (mon: number) => number): Walk[] {
  let current = map;
  const chains = new Map<number, At[] | null>();
  // by square, the creature that last stepped onto it
  const arrived = new Map<number, number>();
  for (const event of events) {
    if (event.type === "map") {
      current = current.slice();
      for (const cell of event.cells) current[cell.y * COLNO + cell.x] = cell;
    } else if (event.type === "map_clear") {
      current = current.map(() => null);
      chains.clear();
      arrived.clear();
    } else if (event.type === "fx") {
      for (const e of event.events) {
        if (e.kind !== "move") continue;
        arrived.set(e.y * COLNO + e.x, e.mon);
        const path = chains.get(e.mon);
        const step = Math.max(Math.abs(e.x - e.fx), Math.abs(e.y - e.fy)) === 1;
        const last = path?.at(-1);
        if (path === null || !step || !e.seen || (last && (last.x !== e.fx || last.y !== e.fy))) chains.set(e.mon, null);
        else if (path) path.push({ x: e.x, y: e.y });
        else chains.set(e.mon, [{ x: e.fx, y: e.fy }, { x: e.x, y: e.y }]);
      }
    }
  }
  const walks: Walk[] = [];
  for (const [mon, path] of chains) {
    if (!path) continue;
    const end = path.at(-1)!;
    const at = end.y * COLNO + end.x;
    const cell = current[at];
    if (!cell?.creature || arrived.get(at) !== mon) continue;
    const ms = walkMs(path.length - 1, sinceLast(mon));
    if (ms) walks.push({ mon, path, cell, ms, ease: WALK_EASE });
  }
  return walks;
}

// a diagonal step is one square, as the game counts it
const span = (a: At, b: At) => Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));

/** How far along its path each point of a walk is, in squares. */
function distances(path: At[]): number[] {
  const along = [0];
  for (let i = 1; i < path.length; i++) along.push(along[i - 1]! + span(path[i - 1]!, path[i]!));
  return along;
}

/** How far through its path a pace is, a share of the way, at `t`, a share of its time. */
export function paceAt([x1, y1, x2, y2]: Ease, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const bez = (u: number, a: number, b: number) => 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * b + u ** 3;
  // the curve's x only grows, so halving finds where it is at t
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (bez(mid, x1, x2) < t) lo = mid;
    else hi = mid;
  }
  return bez((lo + hi) / 2, y1, y2);
}

/** Where a walk has got to `elapsed` ms after it began, and how fast it is going there, in squares a millisecond. */
export function walkAt(walk: Pick<Walk, "path" | "ms" | "ease">, elapsed: number): { at: At; speed: number } {
  const along = distances(walk.path);
  const length = along.at(-1)!;
  const t = Math.min(1, Math.max(0, elapsed / walk.ms));
  const d = paceAt(walk.ease, t) * length;
  let i = 1;
  while (i < along.length - 1 && along[i]! < d) i++;
  const from = walk.path[i - 1]!;
  const to = walk.path[i]!;
  const k = along[i]! > along[i - 1]! ? (d - along[i - 1]!) / (along[i]! - along[i - 1]!) : 1;
  const h = 0.001;
  const rate = (paceAt(walk.ease, Math.min(1, t + h)) - paceAt(walk.ease, Math.max(0, t - h))) / (Math.min(1, t + h) - Math.max(0, t - h));
  return { at: { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }, speed: (rate * length) / walk.ms };
}

/**
 * The walk `next` makes when the same creature is still on `last`, a walk shown `now - last.at` ms ago that ends where
 * `next` begins: on from where `last` has got to and as fast as it is going, so quick steps one after another glide on
 * without a jump or a stop between them; `next` itself if `last` has ended or is elsewhere.
 */
export function carryOn(next: Walk, last: (Walk & { at: number }) | undefined, now: number, sinceLast: number): Walk {
  if (!last || now >= last.at + last.ms) return next;
  const end = last.path.at(-1)!;
  const start = next.path[0]!;
  if (end.x !== start.x || end.y !== start.y) return next;
  const { at, speed } = walkAt(last, now - last.at);
  const path = span(at, start) > 0.001 ? [at, ...next.path] : next.path;
  const ms = Math.max(next.ms, Math.min(2 * sinceLast, CARRY_MAX_MS));
  // the curve's slope at its start is the speed it starts at, as a share of the way a share of the time; up to 3, past
  // which it would overshoot its end
  const slope = Math.min(3, (speed * ms) / distances(path).at(-1)!);
  return { ...next, path, ms, ease: [1 / 3, slope / 3, 2 / 3, 1] };
}

/** A walk's pace as CSS gives it. */
export const walkEasing = (walk: Pick<Walk, "ease">) => `cubic-bezier(${walk.ease.join(", ")})`;

/** A walk's keyframes, one for each point of its path, as moves from the map's top left in squares, spaced as they're apart. */
export function walkFrames(path: Walk["path"]): { transform: string; offset: number }[] {
  const along = distances(path);
  const length = along.at(-1)!;
  return path.map((p, i) => ({ transform: `translate(${p.x * 100}%, ${p.y * 100}%)`, offset: length ? along[i]! / length : i / (path.length - 1) }));
}
