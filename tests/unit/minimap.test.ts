import { expect, test } from "vitest";
import { minimapFills } from "../../src/port/minimap";
import type { MapCell } from "../../src/protocol";

const cell = (x: number, kind: number | undefined, under?: MapCell): MapCell => ({
  x,
  y: 2,
  glyph: 0,
  tile: 0,
  bgTile: -1,
  ch: 0,
  color: 0,
  glyphFlags: 0,
  marks: 0,
  symbol: "",
  kind,
  under,
});

test("each square is coloured by what it shows, and one with nothing to show isn't drawn", () => {
  const fills = minimapFills([cell(1, 1), cell(2, 2), cell(3, 5), cell(4, 11), cell(5, 12), cell(6, 0), cell(7, undefined), null]);
  expect(fills.map((f) => f.x)).toEqual([1, 2, 3, 4, 5]);
  expect(new Set(fills.map((f) => f.color)).size).toBe(5);
});

test("a beam or explosion passing over a square shows what's beneath it", () => {
  const [fill] = minimapFills([cell(3, 0, cell(3, 5))]);
  expect(fill).toEqual({ x: 3, y: 2, color: minimapFills([cell(3, 5)])[0].color });
});

test("the hero is drawn last, so nothing covers it", () => {
  const fills = minimapFills([cell(1, 13), cell(2, 2)]);
  expect(fills.map((f) => [f.x, f.hero])).toEqual([
    [2, undefined],
    [1, true],
  ]);
});
