import { expect, test } from "vitest";
import type { FxEvent } from "../../src/port/fx";
import { LUNGE_MS, motionsFor } from "../../src/port/motion";
import { COLNO, ROWNO } from "../../src/port/state";
import type { GameEvent, MapCell } from "../../src/protocol";

const HERO = 340;
const JACKAL = 400;
const KITTEN = 410;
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
const fx = (...events: FxEvent[]): GameEvent => ({ type: "fx", events });
const map = (...cells: MapCell[]): GameEvent => ({ type: "map", cells });
const attack = (ax: number, ay: number, x: number, y: number, hit = true, ranged = false): Extract<FxEvent, { kind: "attack" }> => ({
  kind: "attack",
  turn: 1,
  attacker: 0,
  defender: 7,
  x,
  y,
  roll: 5,
  sides: 20,
  tohit: 10,
  hit,
  seen: true,
  ax,
  ay,
  ranged,
  weapon: 0,
  skill: 0,
  wclass: 0,
  bare: true,
});
const damage = (x: number, y: number, seen = true): FxEvent => ({ kind: "damage", turn: 1, target: 7, x, y, amount: 3, seen, adtyp: 0 });
const board = (...cells: MapCell[]) => {
  const squares = new Array<MapCell | null>(COLNO * ROWNO).fill(null);
  for (const c of cells) squares[c.y * COLNO + c.x] = c;
  return squares;
};

test("an attacker lunges at the square it attacks, and the creature hit there shakes at the lunge's peak, pushed away", () => {
  const motions = motionsFor([fx(attack(5, 6, 6, 7), damage(6, 7))], board(cell(5, 6, HERO), cell(6, 7, JACKAL)), 1);
  expect(motions).toEqual([
    { id: 1, x: 5, y: 6, kind: "lunge", dx: 1, dy: 1, hit: true, delay: 0, cell: cell(5, 6, HERO) },
    { id: 2, x: 6, y: 7, kind: "shake", dx: 1, dy: 1, hit: true, delay: LUNGE_MS * 0.4, cell: cell(6, 7, JACKAL) },
  ]);
});

test("a missile, an attacker not beside its target, or one not drawn doesn't lunge, nor does a creature not seen shake", () => {
  const squares = board(cell(5, 6, HERO), cell(9, 6, JACKAL));
  expect(motionsFor([fx(attack(5, 6, 6, 6, true, true), attack(5, 6, 8, 6), attack(4, 6, 5, 6), damage(9, 6, false))], squares, 1)).toEqual([]);
});

test("a creature that moved in and attacked lunges, but not one that took the square of the one that attacked", () => {
  const moved = motionsFor([fx(attack(5, 6, 6, 6)), map(cell(5, 6, JACKAL))], board(cell(5, 6, FLOOR)), 1);
  expect(moved.map((m) => m.kind)).toEqual(["lunge"]);
  const taken = motionsFor([fx(attack(5, 6, 6, 6)), map(cell(5, 6, KITTEN))], board(cell(5, 6, JACKAL)), 1);
  expect(taken).toEqual([]);
});

test("one turn's lunges play one after another, after any still to come, and one square moves one way at a time", () => {
  const squares = board(cell(5, 6, JACKAL), cell(7, 6, KITTEN), cell(6, 6, HERO));
  const motions = motionsFor([fx(attack(5, 6, 6, 6), attack(7, 6, 6, 6), attack(5, 6, 6, 6))], squares, 1, 50);
  expect(motions.map((m) => [m.x, m.delay])).toEqual([
    [5, 50],
    [7, 160],
    [5, 270],
  ]);
  const twice = motionsFor([fx(damage(6, 6), damage(6, 6))], squares, 1);
  expect(twice.map((m) => m.delay)).toEqual([0, 220]);
});

test("lunges far behind are dropped, so they don't play on after the fight", () => {
  const squares = board(cell(5, 6, JACKAL), cell(6, 6, HERO));
  const attacks = Array.from({ length: 8 }, () => attack(5, 6, 6, 6));
  expect(motionsFor([fx(...attacks)], squares, 1).map((m) => m.delay)).toEqual([0, 150, 300, 450]);
  expect(motionsFor([fx(attack(5, 6, 6, 6))], squares, 1, 1000)).toEqual([]);
});

test("nothing lunges at a target the hero couldn't see, and a clear of the map drops what moved before it", () => {
  const squares = board(cell(5, 6, JACKAL), cell(6, 6, KITTEN));
  expect(motionsFor([fx({ ...attack(5, 6, 6, 6), seen: false })], squares, 1)).toEqual([]);
  const cleared = motionsFor([fx(attack(5, 6, 6, 6)), map(cell(5, 6, JACKAL)), { type: "map_clear" }, map(cell(5, 6, JACKAL))], squares, 1);
  expect(cleared).toEqual([]);
});
