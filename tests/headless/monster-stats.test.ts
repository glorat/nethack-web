import { expect, test } from "vitest";
import { MONSTER_IDS } from "../../src/port/monster-ids";
import { MARK_PEACEFUL, MARK_PET } from "../../src/port/marks";
import { Session } from "./harness";

test("a square names the monster it shows, and an item none", async () => {
  const g = await (await Session.start({ wizard: true, character: "role:Knight,race:human,gender:female,align:lawful", options: "hilite_pet" })).skipText();
  await g.send("\x07");
  await g.getlin("peaceful gnome lord");
  await g.send("\x17");
  await g.getlin("potion of water");
  await g.send("d");
  await g.yn(g.state.inventory.find((i) => /potion/.test(i.text))!.accelerator);
  const marked = (mark: number) => g.state.map.find((c) => c && (c.marks & mark) !== 0)!;
  const shown = (monster: number | undefined) => (monster === undefined ? null : MONSTER_IDS[monster]);
  expect(shown(marked(MARK_PET).monster)).toBe("PONY");
  expect(shown(marked(MARK_PEACEFUL).monster)).toBe("GNOME_LEADER");
  expect(shown(g.hero.monster)).toBe("KNIGHT");
  const potion = g.state.map.find((c) => c?.ch === "!".charCodeAt(0))!;
  expect(potion.monster).toBeUndefined();
});
