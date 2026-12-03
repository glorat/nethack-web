import { expect, test } from "vitest";
import { Session } from "./harness";

test("the map says what each square shows, broadly, for the minimap", async () => {
  const g = await (await Session.start({ wizard: true, options: "hilite_pet" })).skipText();
  // map the level, so its stairs and walls show
  await g.send("\x06");
  const cells = g.state.map.filter((c) => c !== null);
  const kindsOf = (symbol: string) => new Set(cells.filter((c) => c.symbol === symbol).map((c) => c.kind));
  const hero = g.cell(g.hero.x, g.hero.y)!;
  expect(hero.kind).toBe(13);
  expect(cells.filter((c) => c.kind === 13)).toHaveLength(1);
  expect(cells.filter((c) => c.kind === 12)).toHaveLength(1);
  expect(kindsOf(">")).toEqual(new Set([5]));
  // a doorway is drawn as floor
  expect([...kindsOf(".")].every((k) => k === 2 || k === 4)).toBe(true);
  expect(kindsOf(".")).toContain(2);
  // an open door is drawn as a wall's line
  for (const wall of ["-", "|"]) expect([...kindsOf(wall)].every((k) => k === 1 || k === 4)).toBe(true);
  expect(kindsOf("-")).toContain(1);
  expect(kindsOf("#")).toEqual(new Set([3]));
});

test("a pet is only told apart where the map marks pets", async () => {
  const g = await (await Session.start({ options: "!hilite_pet" })).skipText();
  const cells = g.state.map.filter((c) => c !== null);
  expect(cells.filter((c) => c.kind === 12)).toEqual([]);
  expect(cells.filter((c) => c.kind === 11).length).toBeGreaterThan(0);
});
