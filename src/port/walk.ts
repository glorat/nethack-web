import type { GameEvent, MapCell } from "../protocol";
import { STEP_MS } from "./slide";
import { COLNO } from "./state";

type At = { x: number; y: number };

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
  /** How long it takes to settle at its end. */
  ms: number;
  /** How fast it sets off, in squares a millisecond. */
  speed: number;
}

/*
 * A walk chases the creature's square like a critically damped spring: the further behind, the harder it's pulled, so
 * a step from a standstill eases in and out, and twenty squares of travel take a little longer than one, not twenty
 * times as long. Its stiffness has a single step 95% of the way there in STEP_MS; held keys keep it within a square
 * and a bit of where it is, and two and a half at 33 steps a second.
 */
const STIFFNESS = 4.74 / STEP_MS;
// a walk has settled when this close to its end, in squares
const SETTLED = 0.005;

/** How far along a chase of `length` squares, setting off at `speed`, is `t` ms in, and how fast it's going there. */
function chase(length: number, speed: number, t: number): { along: number; speed: number } {
  const pull = speed - STIFFNESS * length;
  const decay = Math.exp(-STIFFNESS * t);
  return { along: length + (pull * t - length) * decay, speed: (speed - STIFFNESS * pull * t) * decay };
}

/** The time a chase of `length` squares, setting off at `speed`, takes to get `along` squares along. */
function chaseTime(length: number, speed: number, along: number): number {
  let lo = 0;
  let hi = 1;
  while (chase(length, speed, hi).along < along) hi *= 2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (chase(length, speed, mid).along < along) lo = mid;
    else hi = mid;
  }
  return hi;
}

/**
 * A walk along `path` setting off at `speed`, which is never faster than it can go without passing its end, nor
 * backwards.
 */
export function walkAlong(mon: number, path: At[], cell: MapCell, speed = 0): Walk {
  const length = distances(path).at(-1)!;
  const start = Math.max(0, Math.min(speed, STIFFNESS * length));
  return { mon, path, cell, ms: length > SETTLED ? chaseTime(length, start, length - SETTLED) : 0, speed: start };
}

/**
 * The walks a batch of events shows; `map` is the map before the batch. Each creature is known by the core's number
 * for it, not by its picture, so two that swap places each walk. A creature's moves make one walk if each was a step on
 * from the last, the hero could spot it before each, and it was the last to step onto the square it ends on, which the
 * map shows a creature on after the batch, so nothing the hero couldn't see walks. A teleport, or anything else that
 * isn't a step, leaves that creature where it lands.
 */
export function walksFor(events: GameEvent[], map: (MapCell | null)[]): Walk[] {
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
    walks.push(walkAlong(mon, path, cell));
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

/** Where along its path `along` squares is. */
function pointAt(path: At[], along: number[], d: number): { at: At; next: number } {
  let i = 1;
  while (i < along.length - 1 && along[i]! < d) i++;
  const from = path[i - 1]!;
  const to = path[i]!;
  const k = along[i]! > along[i - 1]! ? Math.min(1, Math.max(0, (d - along[i - 1]!) / (along[i]! - along[i - 1]!))) : 1;
  return { at: { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }, next: i };
}

/**
 * Where a walk has got to `elapsed` ms after it began, how fast it is going there, in squares a millisecond, and the
 * first point of its path it hasn't yet reached.
 */
export function walkAt(walk: Pick<Walk, "path" | "ms" | "speed">, elapsed: number): { at: At; speed: number; next: number } {
  const along = distances(walk.path);
  const length = along.at(-1)!;
  if (elapsed >= walk.ms) return { at: walk.path.at(-1)!, speed: 0, next: walk.path.length };
  const now = chase(length, walk.speed, Math.max(0, elapsed));
  return { ...pointAt(walk.path, along, now.along), speed: now.speed };
}

/**
 * The walk `next` makes when the same creature is still on `last`, a walk shown `now - last.at` ms ago that ends where
 * `next` begins: on from where `last` has got to, through the squares it hasn't reached, and as fast as it is going, so
 * quick steps one after another glide on without a jump or a stop between them; `next` itself if `last` has ended or
 * is elsewhere.
 */
export function carryOn(next: Walk, last: (Walk & { at: number }) | undefined, now: number): Walk {
  if (!last || now >= last.at + last.ms) return next;
  const end = last.path.at(-1)!;
  const start = next.path[0]!;
  if (end.x !== start.x || end.y !== start.y) return next;
  const { at, speed, next: ahead } = walkAt(last, now - last.at);
  const rest = [...last.path.slice(ahead), ...next.path.slice(1)];
  const path = span(at, rest[0]!) > 0.001 ? [at, ...rest] : rest;
  return walkAlong(next.mon, path, next.cell, speed);
}

// a keyframe at least this often, so the browser's straight lines between them follow the chase's curve
const FRAME_MS = 1000 / 60;

/**
 * A walk's keyframes, as moves from the map's top left in squares: one for each frame of its chase, and one as it
 * passes each point of its path, so it turns each corner where it is.
 */
export function walkFrames(walk: Pick<Walk, "path" | "ms" | "speed">): { transform: string; offset: number }[] {
  const along = distances(walk.path);
  const length = along.at(-1)!;
  const place = (p: At) => `translate(${p.x * 100}%, ${p.y * 100}%)`;
  if (!walk.ms) return [{ transform: place(walk.path.at(-1)!), offset: 0 }, { transform: place(walk.path.at(-1)!), offset: 1 }];
  const frames: { t: number; at: At }[] = [{ t: 0, at: walk.path[0]! }];
  for (let t = FRAME_MS; t < walk.ms; t += FRAME_MS) frames.push({ t, at: pointAt(walk.path, along, chase(length, walk.speed, t).along).at });
  along.slice(1, -1).forEach((d, i) => frames.push({ t: chaseTime(length, walk.speed, d), at: walk.path[i + 1]! }));
  frames.push({ t: walk.ms, at: walk.path.at(-1)! });
  return frames.sort((a, b) => a.t - b.t).map(({ t, at }) => ({ transform: place(at), offset: t / walk.ms }));
}
