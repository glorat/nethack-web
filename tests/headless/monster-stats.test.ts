import { expect, test } from "vitest";
import { MARK_PEACEFUL, MARK_PET } from "../../src/port/marks";
import { Session } from "./harness";

// the expected numbers are each monster's infobox on the NetHack Wiki
test("a monster's square gives its base numbers, and an item's or the hero's none", async () => {
  const g = await (await Session.start({ wizard: true, character: "role:Knight,race:human,gender:female,align:lawful", options: "hilite_pet" })).skipText();
  await g.send("\x07");
  await g.getlin("peaceful gnome lord");
  await g.send("\x17");
  await g.getlin("potion of water");
  await g.send("d");
  await g.yn(g.state.inventory.find((i) => /potion/.test(i.text))!.accelerator);
  const stats = (mark: number) => {
    const { x, y } = g.state.map.find((c) => c && (c.marks & mark) !== 0)!;
    return g.monsterStats(x, y);
  };
  expect(stats(MARK_PET)).toEqual({ level: 3, speed: 16, ac: 6, mr: 0 });
  expect(stats(MARK_PEACEFUL)).toEqual({ level: 3, speed: 8, ac: 10, mr: 4 });
  expect(g.monsterStats(g.hero.x, g.hero.y)).toBeNull();
  const potion = g.state.map.find((c) => c?.ch === "!".charCodeAt(0))!;
  expect(g.monsterStats(potion.x, potion.y)).toBeNull();
});
