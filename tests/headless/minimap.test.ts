import { expect, test } from "vitest";
import { Session } from "./harness";

test("the map says what each square shows, broadly, for the minimap", async () => {
  const g = await (await Session.start({ wizard: true })).skipText();
  // map the level, so its stairs and walls show
  await g.send("\x06");
  const cells = g.state.map.filter((c) => c !== null);
  const kindsOf = (symbol: string) => new Set(cells.filter((c) => c.symbol === symbol).map((c) => c.kind));
  const hero = g.cell(g.hero.x, g.hero.y)!;
  expect(hero.kind).toBe(11);
  expect(cells.filter((c) => c.kind === 12)).toHaveLength(1);
  expect(kindsOf(">")).toEqual(new Set([5]));
  expect(kindsOf(".")).toEqual(new Set([2]));
  // an open door is drawn as a wall's line
  for (const wall of ["-", "|"]) expect([...kindsOf(wall)].every((k) => k === 1 || k === 4)).toBe(true);
  expect(kindsOf("-")).toContain(1);
  expect(kindsOf("#")).toEqual(new Set([3]));
});
