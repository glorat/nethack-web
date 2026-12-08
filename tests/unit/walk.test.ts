import { expect, test } from "vitest";
import type { FxEvent } from "../../src/port/fx";
import { STEP_MS } from "../../src/port/slide";
import { COLNO, ROWNO } from "../../src/port/state";
import { carryOn, paceAt, WALK_EASE, type Walk, walkAt, walkFrames, walkMs, walksFor } from "../../src/port/walk";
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
const LONG_AGO = 10_000;

test("a step walks the creature from its square to the next, as the map shows it there", () => {
  const before = mapOf(cell(10, 5, HERO), cell(20, 5, JACKAL));
  const walks = walksFor([fx(move(0, 10, 5, 11, 5), move(7, 20, 5, 19, 6)), map(cell(10, 5, FLOOR), cell(11, 5, HERO), cell(20, 5, FLOOR), cell(19, 6, JACKAL))], before, () => LONG_AGO);
  expect(walks.map((w) => [w.mon, w.path, w.cell.glyph, w.ms])).toEqual([
    [0, [{ x: 10, y: 5 }, { x: 11, y: 5 }], HERO, STEP_MS],
    [7, [{ x: 20, y: 5 }, { x: 19, y: 6 }], JACKAL, STEP_MS],
  ]);
});

test("the steps of a run or travel between screen updates make one walk along the way it went", () => {
  const steps = [move(0, 10, 5, 11, 5), move(0, 11, 5, 12, 6), move(0, 12, 6, 13, 6)];
  const [walk] = walksFor([fx(...steps), map(cell(10, 5, FLOOR), cell(13, 6, HERO))], mapOf(cell(10, 5, HERO)), () => 50);
  expect(walk!.path).toEqual([{ x: 10, y: 5 }, { x: 11, y: 5 }, { x: 12, y: 6 }, { x: 13, y: 6 }]);
  // no longer than the time since the last walk, to keep up
  expect(walk!.ms).toBe(50);
});

test("a teleport, a creature the hero couldn't spot or the map doesn't show, or one another took the square from doesn't walk", () => {
  const before = mapOf(cell(10, 5, HERO), cell(20, 5, JACKAL));
  // teleported
  expect(walksFor([fx(move(0, 10, 5, 30, 12)), map(cell(30, 12, HERO))], before, () => LONG_AGO)).toEqual([]);
  // stepped, then teleported
  expect(walksFor([fx(move(0, 10, 5, 11, 5), move(0, 11, 5, 30, 12)), map(cell(30, 12, HERO))], before, () => LONG_AGO)).toEqual([]);
  // out of sight where it went
  expect(walksFor([fx(move(7, 20, 5, 21, 5)), map(cell(20, 5, FLOOR))], before, () => LONG_AGO)).toEqual([]);
  // couldn't be spotted where it came from
  expect(walksFor([fx(move(8, 30, 5, 31, 5, false)), map(cell(31, 5, JACKAL))], before, () => LONG_AGO)).toEqual([]);
  // another stepped onto its square after it
  expect(walksFor([fx(move(7, 20, 5, 21, 5), move(9, 22, 5, 21, 5)), map(cell(20, 5, FLOOR), cell(21, 5, HERO + 1))], before, () => LONG_AGO).map((w) => w.mon)).toEqual([9]);
});

test("the hero swapping places with its pet walks, though the pet showed on the hero's square first", () => {
  // the pet's step onto the hero's square came in an update before the hero's own
  const before = mapOf(cell(29, 17, JACKAL));
  const walks = walksFor([fx(move(0, 29, 17, 28, 17)), map(cell(28, 17, HERO), cell(29, 17, JACKAL))], before, () => LONG_AGO);
  expect(walks.map((w) => [w.mon, w.path])).toEqual([[0, [{ x: 29, y: 17 }, { x: 28, y: 17 }]]]);
});

test("a creature that looks different where it ends up walks there as it looks now", () => {
  const before = mapOf(cell(20, 5, JACKAL));
  const [walk] = walksFor([fx(move(7, 20, 5, 21, 5)), map(cell(20, 5, FLOOR), cell(21, 5, JACKAL + 1))], before, () => LONG_AGO);
  expect(walk!.cell.glyph).toBe(JACKAL + 1);
});

test("each creature's walk keeps up with its own last walk, not another's that has only just walked", () => {
  const before = mapOf(cell(10, 5, HERO), cell(20, 5, JACKAL));
  const events = [fx(move(0, 10, 5, 11, 5), move(7, 20, 5, 21, 5)), map(cell(11, 5, HERO), cell(21, 5, JACKAL))];
  const walks = walksFor(events, before, (mon) => (mon === 7 ? 3 : LONG_AGO));
  expect(walks.map((w) => [w.mon, w.ms])).toEqual([[0, STEP_MS]]);
});

test("steps quicker than the slides keep up, and very quick ones don't walk", () => {
  expect(walkMs(1, LONG_AGO)).toBe(STEP_MS);
  expect(walkMs(7, 60)).toBe(60);
  expect(walkMs(1, 10)).toBe(0);
});

test("a walk goes through each point of its path, a square being its picture's own size, each reached as far in as it is along", () => {
  expect(walkFrames([{ x: 0.5, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }])).toEqual([
    { transform: "translate(50%, 0%)", offset: 0 },
    { transform: "translate(100%, 0%)", offset: 0.2 },
    { transform: "translate(100%, 200%)", offset: 1 },
  ]);
});

const step = (x: number, y: number, ms = STEP_MS): Walk => ({ mon: 0, path: [{ x, y }, { x: x + 1, y }], cell: cell(x + 1, y, HERO), ms, ease: WALK_EASE });

test("a pace starts at the start, ends at the end, and an ease-out is well on its way halfway through", () => {
  expect(paceAt(WALK_EASE, 0)).toBe(0);
  expect(paceAt(WALK_EASE, 1)).toBe(1);
  expect(paceAt(WALK_EASE, 0.5)).toBeGreaterThan(0.8);
  expect(paceAt([0.25, 0.25, 0.75, 0.75], 0.3)).toBeCloseTo(0.3);
});

test("a walk is where its pace has got it to, at the speed it's going there", () => {
  const linear = { path: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], ms: 100, ease: [0.25, 0.25, 0.75, 0.75] as const };
  const { at, speed } = walkAt(linear, 75);
  expect(at.x).toBeCloseTo(1);
  expect(at.y).toBeCloseTo(0.5);
  expect(speed).toBeCloseTo(0.02);
  expect(walkAt(linear, 500).at).toEqual({ x: 1, y: 1 });
});

test("a step taken while the last is still sliding goes on from where it has got to, at the speed it's going", () => {
  const last = { ...step(10, 5), at: 1000 };
  const now = 1000 + 40;
  const next = carryOn(step(11, 5, walkMs(1, 40)), last, now, 40);
  const was = walkAt(last, 40);
  // no jump: it starts where the last is drawn
  expect(next.path[0]!.x).toBeCloseTo(was.at.x);
  expect(next.path.slice(1)).toEqual([{ x: 11, y: 5 }, { x: 12, y: 5 }]);
  // no stop: it starts as fast as the last was going
  expect(walkAt(next, 0).speed).toBeCloseTo(was.speed, 3);
  // still going when a next step at the same pace comes, and easing to a stop at its end
  expect(next.ms).toBe(80);
  expect(walkAt(next, next.ms).speed).toBeCloseTo(0, 3);
});

test("a step after the last has ended, or from somewhere else, starts afresh", () => {
  const last = { ...step(10, 5), at: 1000 };
  expect(carryOn(step(11, 5), last, 1000 + STEP_MS + 1, 500)).toEqual(step(11, 5));
  expect(carryOn(step(20, 5), last, 1040, 40)).toEqual(step(20, 5));
  expect(carryOn(step(11, 5), undefined, 1040, 40)).toEqual(step(11, 5));
});
