import { expect, test } from "vitest";
import { monsterStats } from "../../src/port/monster-stats";
import { MONSTER_IDS, type MonsterId } from "../../src/port/monster-ids";

const stats = (id: MonsterId) => monsterStats(MONSTER_IDS.indexOf(id));

// as each monster's infobox on the NetHack Wiki gives them
test("a monster's base numbers are the wiki's", () => {
  expect(stats("FLOATING_EYE")).toBe("Base level 2 · Speed 1 · Base AC 9 · Base MR 10");
  expect(stats("SOLDIER_ANT")).toBe("Base level 3 · Speed 18 · Base AC 3 · Base MR 0");
  expect(stats("MIND_FLAYER")).toBe("Base level 9 · Speed 12 · Base AC 5 · Base MR 90");
  expect(stats("MINOTAUR")).toBe("Base level 15 · Speed 15 · Base AC 6 · Base MR 0");
});
