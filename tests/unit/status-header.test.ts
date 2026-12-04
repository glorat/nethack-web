import { expect, test } from "vitest";
import { heroText, levelBanner, levelGained, levelText } from "../../src/port/status-header";

test("the hero's line gives alignment, race and form", () => {
  expect(heroText("Neutral", "human valkyrie")).toBe("Neutral human valkyrie");
  expect(heroText("Neutral", "(human) newt")).toBe("Neutral (human) newt");
  expect(heroText("Neutral", "")).toBe("Neutral");
});

test("the level's line names the dungeon, and its own level where that differs from the depth", () => {
  expect(levelText("Dlvl:5", "The Dungeons of Doom", 5)).toBe("The Dungeons of Doom: level 5");
  expect(levelText("Dlvl:5", "The Gnomish Mines", 3)).toBe("The Gnomish Mines 3: level 5");
  expect(levelText("Dlvl: 12", "Sokoban", 4)).toBe("Sokoban 4: level 12");
  expect(levelText("Home 1", "The Quest", 1)).toBe("The Quest: Home 1");
  expect(levelText("Fort Ludios", "Fort Ludios", 1)).toBe("Fort Ludios");
  expect(levelText("Earth", "The Elemental Planes", 1)).toBe("The Elemental Planes: Earth");
  expect(levelText("Dlvl:1", "", 0)).toBe("Dlvl:1");
});

test("a new level's banner names its dungeon and level, or the level's own name", () => {
  expect(levelBanner("Dlvl:5", "The Gnomish Mines")).toEqual({ title: "The Gnomish Mines", subtitle: "Level 5" });
  expect(levelBanner("Home 1", "The Quest")).toEqual({ title: "Home 1", subtitle: "The Quest" });
  expect(levelBanner("Fort Ludios", "Fort Ludios")).toEqual({ title: "Fort Ludios", subtitle: "" });
});

test("a level gained is the hero's own, not a form's, and not one lost", () => {
  const status = (xp: string, hd = "") => ({ BL_TITLE: { text: "Agnes the Stripling", color: 0, percent: 0 }, BL_XP: { text: xp, color: 0, percent: 0 }, ...(hd ? { BL_HD: { text: hd, color: 0, percent: 0 } } : {}) });
  expect(levelGained(status("4"), status("5"))).toBe(5);
  expect(levelGained(status("5"), status("5"))).toBeNull();
  expect(levelGained(status("5"), status("4"))).toBeNull();
  // polymorphed, or changing back
  expect(levelGained(status("", "3"), status("", "4"))).toBeNull();
  expect(levelGained(status("", "3"), status("5"))).toBeNull();
  // no status before, as when a game starts
  expect(levelGained({}, status("5"))).toBeNull();
});
