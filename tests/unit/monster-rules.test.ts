import { expect, test } from "vitest";
import { corpseIntrinsics, eating, type Monster, parseMonsterTable, respectsElbereth } from "../../src/port/monster-rules";
import table from "../../src/port/monsters.json";

const { monsters } = parseMonsterTable(table);
const monster = (id: string): Monster => {
  const m = monsters.find((x) => x.id === id);
  if (!m) throw new Error(`no ${id}`);
  return m;
};
const round = (chances: object) => Object.fromEntries(Object.entries(chances).map(([g, c]) => [g, Number((c as number).toFixed(4))]));

test("each monster is at its number in the core, under its own id", () => {
  expect(monsters[0]!.id).toBe("GIANT_ANT");
  expect(new Set(monsters.map((m) => m.id)).size).toBe(monsters.length);
  expect(monsters.filter((m) => m.name === "wererat").map((m) => m.id)).toEqual(["WERERAT", "HUMAN_WERERAT"]);
});

test("every monster the rules name is in the table", () => {
  const named = ["FLOATING_EYE", "MIND_FLAYER", "MASTER_MIND_FLAYER", "DEATH", "FAMINE", "PESTILENCE", "COCKATRICE", "CHICKATRICE", "MEDUSA",
    "LIZARD", "LICHEN", "ACID_BLOB", "GRAY_OOZE", "BROWN_PUDDING", "GREEN_SLIME", "BLACK_PUDDING", "KILLER_BEE", "SCORPION", "LITTLE_DOG", "DOG",
    "LARGE_DOG", "KITTEN", "HOUSECAT", "LARGE_CAT", "WRAITH", "HUMAN_WERERAT", "HUMAN_WEREJACKAL", "HUMAN_WEREWOLF", "NURSE", "STALKER",
    "YELLOW_LIGHT", "GIANT_BAT", "BAT", "SMALL_MIMIC", "LARGE_MIMIC", "GIANT_MIMIC", "QUANTUM_MECHANIC", "CHAMELEON", "DOPPELGANGER", "SANDESTIN",
    "GENETIC_ENGINEER", "DISPLACER_BEAST", "DISENCHANTER", "VIOLET_FUNGUS", "NEWT", "ANGEL", "MINOTAUR"];
  for (const id of named) expect(() => monster(id)).not.toThrow();
});

test("a corpse gives one of its gifts, chosen evenly, by a roll on the monster's level", () => {
  expect(round(corpseIntrinsics(monster("TENGU")))).toEqual({ POISON: 0.1333, TELEPORT: 0.2, TELEPORT_CONTROL: 0.1667 });
  // a quarter of killer bees and scorpions give poison resistance whatever their level
  expect(round(corpseIntrinsics(monster("KILLER_BEE")))).toEqual({ POISON: 0.3 });
  expect(corpseIntrinsics(monster("FLOATING_EYE"))).toEqual({ TELEPAT: 1 });
  // a giant's Strength on its own comes half the time
  expect(corpseIntrinsics(monster("HILL_GIANT"))).toEqual({ STRENGTH: 0.5 });
});

test("a corpse whose own effect skips the usual roll gives none of its gifts", () => {
  for (const id of ["DEATH", "QUANTUM_MECHANIC", "GENETIC_ENGINEER", "WRAITH"]) expect(eating(monster(id))!.gifts, id).toEqual({});
  expect(eating(monster("DEATH"))!.effects).toContain("Kills you.");
});

test("a mind flayer gives telepathy only when it doesn't raise Intelligence", () => {
  const e = eating(monster("MIND_FLAYER"))!;
  expect(e.gifts).toEqual({ TELEPAT: 0.5 });
  expect(e.effects.join(" ")).toMatch(/Intelligence/);
});

test("puddings and slime leave globs, which are eaten as corpses are", () => {
  expect(Object.keys(eating(monster("GRAY_OOZE"))!.gifts).sort()).toEqual(["COLD", "FIRE", "POISON"]);
  const slime = eating(monster("GREEN_SLIME"))!.effects;
  expect(slime).toContain("Starts turning you into green slime, unless you can't change form.");
  expect(slime.some((s) => s.startsWith("If you resist acid, usually poisons you"))).toBe(true);
  expect(eating(monster("YELLOW_LIGHT"))).toBeNull();
});

test("a cockatrice turns you to stone, but gives its gifts to a hero who resists stoning", () => {
  const e = eating(monster("COCKATRICE"))!;
  expect(e.effects).toContain("Turns you to stone, unless you resist stoning.");
  expect(round(e.gifts)).toEqual({ POISON: 0.1667, STONE: 0.4444 });
});

test("effects that fall through to the next case add up as the core's do", () => {
  expect(eating(monster("STALKER"))!.effects).toContain("Stuns you for 60 turns.");
  expect(eating(monster("BAT"))!.effects).toContain("Stuns you for 30 turns.");
  expect(eating(monster("LIZARD"))!.effects).toEqual(["Never rots.", "Cures stoning.", "Cuts stun and confusion short."]);
});

test("hallucination and magical energy come from what the monster attacks with", () => {
  expect(eating(monster("YELLOW_MOLD"))!.effects).toContain("Makes you hallucinate for 200 turns.");
  expect(eating(monster("KOBOLD_SHAMAN"))!.effects).toContain("May restore a little magical energy.");
});

test("humans, uniques, Riders, Angels, minotaurs and lawful minions never respect Elbereth", () => {
  for (const id of ["SOLDIER", "MEDUSA", "DEATH", "ANGEL", "MINOTAUR", "ALEAX"]) expect(respectsElbereth(monster(id)), id).toBe(false);
  for (const id of ["JACKAL", "DWARF", "TROLL"]) expect(respectsElbereth(monster(id)), id).toBe(true);
});
