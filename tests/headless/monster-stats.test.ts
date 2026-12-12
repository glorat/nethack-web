import { expect, test } from "vitest";
import { MONSTER_IDS } from "../../src/port/monster-ids";
import { glyphMonster } from "../../src/port/monster-stats";
import { MARK_PEACEFUL, MARK_PET } from "../../src/port/marks";
import { Session } from "./harness";

const shown = (glyph: number) => {
  const monster = glyphMonster(glyph);
  return monster === null ? null : MONSTER_IDS[monster];
};

test("a square's picture names the monster on it, pet or not", async () => {
  const g = await (await Session.start({ wizard: true, character: "role:Knight,race:human,gender:female,align:lawful", options: "hilite_pet" })).skipText();
  await g.send("\x07");
  await g.getlin("peaceful gnome lord");
  const square = (mark: number) => g.state.map.find((c) => c && (c.marks & mark) !== 0)!;
  expect(shown(square(MARK_PET).glyph)).toBe("PONY");
  expect(shown(square(MARK_PEACEFUL).glyph)).toBe("GNOME_LEADER");
  expect(shown(g.hero.glyph)).toBe("KNIGHT");
  const floor = g.state.map.find((c) => c?.ch === ".".charCodeAt(0))!;
  expect(shown(floor.glyph)).toBeNull();
});
