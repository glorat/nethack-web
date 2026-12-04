import { expect, test } from "vitest";
import { dyingFor } from "../../src/port/dying";
import { COLNO, ROWNO } from "../../src/port/state";
import type { GameEvent, MapCell } from "../../src/protocol";

const cell = (x: number, y: number, glyph: number): MapCell => ({ x, y, glyph, tile: glyph, bgTile: -1, ch: 0, color: 0, glyphFlags: 0, marks: 0, symbol: "" });
const death = (x: number, y: number, seen = true): GameEvent => ({ type: "fx", events: [{ kind: "death", turn: 1, mon: 7, species: 3, x, y, seen, mclass: 100, size: 1 }] });
const empty = () => new Array<MapCell | null>(COLNO * ROWNO).fill(null);
const JACKAL = 400;
const CORPSE = 900;

test("a monster seen to die fades as its square looked when the death came, before the map takes it away", () => {
  const map = empty();
  map[6 * COLNO + 5] = cell(5, 6, JACKAL);
  const events: GameEvent[] = [death(5, 6), { type: "map", cells: [cell(5, 6, CORPSE)] }];
  expect(dyingFor(events, map, 3)).toEqual([{ id: 3, x: 5, y: 6, cell: cell(5, 6, JACKAL) }]);
});

test("the map is followed through the batch, so a monster drawn earlier in it fades too", () => {
  const events: GameEvent[] = [{ type: "map", cells: [cell(5, 6, JACKAL)] }, death(5, 6), { type: "map", cells: [cell(5, 6, CORPSE)] }];
  expect(dyingFor(events, empty(), 1)).toEqual([{ id: 1, x: 5, y: 6, cell: cell(5, 6, JACKAL) }]);
});

test("a death the hero didn't see, or on a square never drawn, shows nothing", () => {
  const map = empty();
  map[6 * COLNO + 5] = cell(5, 6, JACKAL);
  expect(dyingFor([death(5, 6, false)], map, 1)).toEqual([]);
  expect(dyingFor([death(7, 8)], map, 1)).toEqual([]);
  expect(dyingFor([{ type: "map_clear" }, death(5, 6)], map, 1)).toEqual([]);
});

test("a beam passing over the square fades the monster beneath it, not the beam", () => {
  const map = empty();
  map[6 * COLNO + 5] = { ...cell(5, 6, 4067), under: cell(5, 6, JACKAL) };
  expect(dyingFor([death(5, 6)], map, 1)).toEqual([{ id: 1, x: 5, y: 6, cell: cell(5, 6, JACKAL) }]);
});
