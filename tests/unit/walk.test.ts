import { expect, test } from "vitest";
import type { FxEvent } from "../../src/port/fx";
import { STEP_MS } from "../../src/port/slide";
import { COLNO, ROWNO } from "../../src/port/state";
import { carryOn, type Walk, walkAlong, walkAt, walkFrames, walksFor } from "../../src/port/walk";
import type { GameEvent, MapCell } from "../../src/protocol";

const HERO = 340;
const JACKAL = 400;
const FLOOR = 2400;
const cell = (x: number, y: number, glyph: number): MapCell => ({
  x,
  y,
  glyph,
  tile: glyph,
  bgTile: -1,
  ch: 0,
  color: 0,
  glyphFlags: 0,
  marks: 0,
  symbol: "",
  ...(glyph === FLOOR ? {} : { creature: true as const }),
});
const blank = () => new Array<MapCell | null>(COLNO * ROWNO).fill(null);
const mapOf = (...cells: MapCell[]) => {
  const m = blank();
  for (const c of cells) m[c.y * COLNO + c.x] = c;
  return m;
};
const move = (mon: number, fx: number, fy: number, x: number, y: number, seen = true): FxEvent => ({ kind: "move", turn: 1, mon, fx, fy, x, y, seen });
const fx = (...events: FxEvent[]): GameEvent => ({ type: "fx", events });
const map = (...cells: MapCell[]): GameEvent => ({ type: "map", cells });

test("a step walks the creature from its square to the next, as the map shows it there", () => {
  const before = mapOf(cell(10, 5, HERO), cell(20, 5, JACKAL));
  const walks = walksFor([fx(move(0, 10, 5, 11, 5), move(7, 20, 5, 19, 6)), map(cell(10, 5, FLOOR), cell(11, 5, HERO), cell(20, 5, FLOOR), cell(19, 6, JACKAL))], before);
  expect(walks.map((w) => [w.mon, w.path, w.cell.glyph, w.speed])).toEqual([
    [0, [{ x: 10, y: 5 }, { x: 11, y: 5 }], HERO, 0],
    [7, [{ x: 20, y: 5 }, { x: 19, y: 6 }], JACKAL, 0],
  ]);
});

test("the steps of a run or travel between screen updates make one walk along the way it went", () => {
  const steps = [move(0, 10, 5, 11, 5), move(0, 11, 5, 12, 6), move(0, 12, 6, 13, 6)];
  const [walk] = walksFor([fx(...steps), map(cell(10, 5, FLOOR), cell(13, 6, HERO))], mapOf(cell(10, 5, HERO)));
  expect(walk!.path).toEqual([{ x: 10, y: 5 }, { x: 11, y: 5 }, { x: 12, y: 6 }, { x: 13, y: 6 }]);
  // three squares take longer than one, but not three times as long
  const one = walkAlong(0, walk!.path.slice(0, 2), walk!.cell);
  expect(walk!.ms).toBeGreaterThan(one.ms);
  expect(walk!.ms).toBeLessThan(1.5 * one.ms);
});

test("a teleport, a creature the hero couldn't spot or the map doesn't show, or one another took the square from doesn't walk", () => {
  const before = mapOf(cell(10, 5, HERO), cell(20, 5, JACKAL));
  // teleported
  expect(walksFor([fx(move(0, 10, 5, 30, 12)), map(cell(30, 12, HERO))], before)).toEqual([]);
  // stepped, then teleported
  expect(walksFor([fx(move(0, 10, 5, 11, 5), move(0, 11, 5, 30, 12)), map(cell(30, 12, HERO))], before)).toEqual([]);
  // out of sight where it went
  expect(walksFor([fx(move(7, 20, 5, 21, 5)), map(cell(20, 5, FLOOR))], before)).toEqual([]);
  // couldn't be spotted where it came from
  expect(walksFor([fx(move(8, 30, 5, 31, 5, false)), map(cell(31, 5, JACKAL))], before)).toEqual([]);
  // another stepped onto its square after it
  expect(walksFor([fx(move(7, 20, 5, 21, 5), move(9, 22, 5, 21, 5)), map(cell(20, 5, FLOOR), cell(21, 5, HERO + 1))], before).map((w) => w.mon)).toEqual([9]);
});

test("the hero swapping places with its pet walks, though the pet showed on the hero's square first", () => {
  // the pet's step onto the hero's square came in an update before the hero's own
  const before = mapOf(cell(29, 17, JACKAL));
  const walks = walksFor([fx(move(0, 29, 17, 28, 17)), map(cell(28, 17, HERO), cell(29, 17, JACKAL))], before);
  expect(walks.map((w) => [w.mon, w.path])).toEqual([[0, [{ x: 29, y: 17 }, { x: 28, y: 17 }]]]);
});

test("a creature that looks different where it ends up walks there as it looks now", () => {
  const before = mapOf(cell(20, 5, JACKAL));
  const [walk] = walksFor([fx(move(7, 20, 5, 21, 5)), map(cell(20, 5, FLOOR), cell(21, 5, JACKAL + 1))], before);
  expect(walk!.cell.glyph).toBe(JACKAL + 1);
});

const step = (x: number, y: number) => walkAlong(0, [{ x, y }, { x: x + 1, y }], cell(x + 1, y, HERO));
const along = (walk: Walk, t: number) => walkAt(walk, t).at.x - walk.path[0]!.x;

test("a step from a standstill eases in, is nearly there by a step's time, and settles at its end without passing it", () => {
  const walk = step(10, 5);
  expect(along(walk, 0)).toBe(0);
  expect(along(walk, 1000 / 60)).toBeLessThan(0.15);
  expect(along(walk, STEP_MS)).toBeCloseTo(0.95, 2);
  expect(walkAt(walk, walk.ms).at).toEqual({ x: 11, y: 5 });
  for (let t = 0; t < walk.ms; t += 5) expect(along(walk, t)).toBeLessThanOrEqual(along(walk, t + 5));
});

test("a long way behind closes quickly: twenty squares take well under twice a step's time to settle", () => {
  const path = Array.from({ length: 21 }, (_, i) => ({ x: i, y: 0 }));
  expect(walkAlong(0, path, cell(20, 0, HERO)).ms).toBeLessThan(2 * step(0, 0).ms);
});

test("a walk's keyframes start and end at its ends, and pass each point of its path, a square being its picture's own size", () => {
  const walk = walkAlong(0, [{ x: 0.5, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }], cell(1, 2, HERO));
  const frames = walkFrames(walk);
  expect(frames[0]).toEqual({ transform: "translate(50%, 0%)", offset: 0 });
  expect(frames.at(-1)).toEqual({ transform: "translate(100%, 200%)", offset: 1 });
  expect(frames.map((f) => f.transform)).toContain("translate(100%, 0%)");
  for (let i = 1; i < frames.length; i++) expect(frames[i]!.offset).toBeGreaterThan(frames[i - 1]!.offset);
  expect(frames.length).toBeGreaterThan(walk.ms / (1000 / 60));
});

test("a step taken while the last is still sliding goes on from where it has got to, at the speed it's going", () => {
  const last = { ...step(10, 5), at: 1000 };
  const next = carryOn(step(11, 5), last, 1040);
  const was = walkAt(last, 40);
  // no jump: it starts where the last is drawn
  expect(next.path[0]!.x).toBeCloseTo(was.at.x);
  expect(next.path.slice(1)).toEqual([{ x: 11, y: 5 }, { x: 12, y: 5 }]);
  // no stop: it starts as fast as the last was going
  expect(next.speed).toBeCloseTo(was.speed, 6);
  expect(walkAt(next, next.ms).at).toEqual({ x: 12, y: 5 });
});

test("held keys keep the creature a square or two behind at most, walking every square it stepped", () => {
  for (const [gap, most] of [
    [83, 1.25],
    [30, 2.5],
  ]) {
    let shown = { ...step(0, 5), at: 0 };
    for (let i = 1; i < 60; i++) {
      const now = i * gap!;
      for (let t = shown.at; t < now; t += 4) expect(i - walkAt(shown, t - shown.at).at.x).toBeLessThan(most!);
      const next = carryOn(step(i, 5), shown, now);
      // the squares it hasn't reached are all still on its way
      expect(next.path.slice(1).map((p) => p.x)).toEqual(Array.from({ length: next.path.length - 1 }, (_, k) => i + 2 - (next.path.length - 1) + k));
      shown = { ...next, at: now };
    }
  }
});

test("a step after the last has ended, or from somewhere else, starts afresh", () => {
  const last = { ...step(10, 5), at: 1000 };
  expect(carryOn(step(11, 5), last, 1000 + last.ms + 1)).toEqual(step(11, 5));
  expect(carryOn(step(20, 5), last, 1040)).toEqual(step(20, 5));
  expect(carryOn(step(11, 5), undefined, 1040)).toEqual(step(11, 5));
});
