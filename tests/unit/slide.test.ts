import { expect, test } from "vitest";
import type { MapCell } from "../../src/protocol";
import { HERO } from "../../src/port/minimap";
import { coast, glides, heroStep, STEP_MS, stepMs } from "../../src/port/slide";
import { COLNO, ROWNO } from "../../src/port/state";

const cell = (x: number, y: number, kind: number): MapCell => ({ x, y, glyph: 1, tile: 1, bgTile: 0, ch: 64, color: 0, glyphFlags: 0, marks: 0, symbol: "@", kind });
const mapWith = (...cells: MapCell[]) => {
  const map: (MapCell | null)[] = new Array(COLNO * ROWNO).fill(null);
  for (const c of cells) map[c.y * COLNO + c.x] = c;
  return map;
};

test("a step to a square next to the hero's is slid in from the way it came", () => {
  expect(heroStep(mapWith(cell(10, 5, HERO)), mapWith(cell(11, 4, HERO)))).toEqual({ x: 11, y: 4, dx: 1, dy: -1 });
});

test("staying put, a teleport, or a hero not shown on either side isn't slid", () => {
  expect(heroStep(mapWith(cell(10, 5, HERO)), mapWith(cell(10, 5, HERO)))).toBeNull();
  expect(heroStep(mapWith(cell(10, 5, HERO)), mapWith(cell(30, 12, HERO)))).toBeNull();
  // a beam drawn over the hero's square
  expect(heroStep(mapWith(cell(10, 5, HERO)), mapWith(cell(11, 5, 0)))).toBeNull();
});

test("quick steps slide only as long as the time between them, and very quick ones not at all", () => {
  expect(stepMs(5000)).toBe(STEP_MS);
  expect(stepMs(60)).toBe(60);
  expect(stepMs(10)).toBe(0);
});

test("the view glides a square or two, and jumps any further", () => {
  expect(glides(32, 0, 32, 32)).toBe(true);
  expect(glides(-64, 64, 32, 32)).toBe(true);
  expect(glides(0, 0, 32, 32)).toBe(false);
  expect(glides(65, 0, 32, 32)).toBe(false);
});

test("the view coasts as NetHack Animated's camera does: about 63% of the way in 0.13s, about 99% in 0.6s", () => {
  expect(coast(0.13)).toBeCloseTo(0.63, 2);
  expect(coast(0.6)).toBeCloseTo(0.99, 2);
  expect(coast(0)).toBe(0);
});
