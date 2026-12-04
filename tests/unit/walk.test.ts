import { expect, test } from "vitest";
import type { FxEvent } from "../../src/port/fx";
import { STEP_MS } from "../../src/port/slide";
import { COLNO, ROWNO } from "../../src/port/state";
import { walkAt, walkMs, walksFor } from "../../src/port/walk";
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
const move = (mon: number, fx: number, fy: number, x: number, y: number): FxEvent => ({ kind: "move", turn: 1, mon, fx, fy, x, y, seen: true });
const fx = (...events: FxEvent[]): GameEvent => ({ type: "fx", events });
const map = (...cells: MapCell[]): GameEvent => ({ type: "map", cells });
const LONG_AGO = 10_000;

test("a step walks the creature from its square to the next, as the map shows it there", () => {
  const before = mapOf(cell(10, 5, HERO), cell(20, 5, JACKAL));
  const walks = walksFor([fx(move(0, 10, 5, 11, 5), move(7, 20, 5, 19, 6)), map(cell(10, 5, FLOOR), cell(11, 5, HERO), cell(20, 5, FLOOR), cell(19, 6, JACKAL))], before, 1, LONG_AGO);
  expect(walks.map((w) => [w.mon, w.path, w.cell.glyph, w.ms])).toEqual([
    [0, [{ x: 10, y: 5 }, { x: 11, y: 5 }], HERO, STEP_MS],
    [7, [{ x: 20, y: 5 }, { x: 19, y: 6 }], JACKAL, STEP_MS],
  ]);
});

test("the steps of a run or travel between screen updates make one walk along the way it went", () => {
  const steps = [move(0, 10, 5, 11, 5), move(0, 11, 5, 12, 6), move(0, 12, 6, 13, 6)];
  const [walk] = walksFor([fx(...steps), map(cell(10, 5, FLOOR), cell(13, 6, HERO))], mapOf(cell(10, 5, HERO)), 1, 50);
  expect(walk!.path).toEqual([{ x: 10, y: 5 }, { x: 11, y: 5 }, { x: 12, y: 6 }, { x: 13, y: 6 }]);
  // no longer than the time since the last walk, to keep up
  expect(walk!.ms).toBe(50);
});

test("a teleport, a creature the map didn't or doesn't show, or one that turned into another doesn't walk", () => {
  const before = mapOf(cell(10, 5, HERO), cell(20, 5, JACKAL));
  // teleported
  expect(walksFor([fx(move(0, 10, 5, 30, 12)), map(cell(30, 12, HERO))], before, 1, LONG_AGO)).toEqual([]);
  // stepped, then teleported
  expect(walksFor([fx(move(0, 10, 5, 11, 5), move(0, 11, 5, 30, 12)), map(cell(30, 12, HERO))], before, 1, LONG_AGO)).toEqual([]);
  // out of sight where it went
  expect(walksFor([fx(move(7, 20, 5, 21, 5)), map(cell(20, 5, FLOOR))], before, 1, LONG_AGO)).toEqual([]);
  // unseen where it came from
  expect(walksFor([fx(move(8, 30, 5, 31, 5)), map(cell(31, 5, JACKAL))], before, 1, LONG_AGO)).toEqual([]);
  // something else there now
  expect(walksFor([fx(move(7, 20, 5, 21, 5)), map(cell(21, 5, HERO + 1))], before, 1, LONG_AGO)).toEqual([]);
});

test("steps quicker than the slides keep up, and very quick ones don't walk", () => {
  expect(walkMs(1, LONG_AGO)).toBe(STEP_MS);
  expect(walkMs(7, 60)).toBe(60);
  expect(walkMs(1, 10)).toBe(0);
});

test("a walk is drawn along its path, easing to a stop at its end", () => {
  const walk = { id: 1, mon: 0, path: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], cell: cell(1, 1, HERO), ms: 100 };
  expect(walkAt(walk, 0)).toEqual({ x: 0, y: 0 });
  expect(walkAt(walk, 1)).toEqual({ x: 1, y: 1 });
  // past the corner before halfway, as it eases out
  expect(walkAt(walk, 0.4).y).toBeGreaterThan(0);
});
