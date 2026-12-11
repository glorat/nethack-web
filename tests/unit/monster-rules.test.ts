import { expect, test } from "vitest";
import { corpseIntrinsics, eating, type Monster, parseMonsterTable, respectsElbereth } from "../../src/port/monster-rules";
import table from "../../src/port/monsters.json";

const { monsters } = parseMonsterTable(table);
const monster = (id: Monster["id"]) => monsters.find((m) => m.id === id)!;
const percent = (chance: number) => `${(chance * 100).toFixed(1)}%`;

test("a corpse gives one of its gifts, chosen evenly, by a roll on the monster's level", () => {
  const rounded = (id: Monster["id"]) => Object.fromEntries(Object.entries(corpseIntrinsics(monster(id))).map(([g, c]) => [g, percent(c)]));
  expect(rounded("TENGU")).toEqual({ POISON: "13.3%", TELEPORT: "20.0%", TELEPORT_CONTROL: "16.7%" });
  // a quarter of killer bees and scorpions give poison resistance whatever their level
  expect(rounded("KILLER_BEE")).toEqual({ POISON: "30.0%" });
  expect(rounded("FLOATING_EYE")).toEqual({ TELEPAT: "100.0%" });
  // a giant's Strength on its own comes half the time
  expect(rounded("HILL_GIANT")).toEqual({ STRENGTH: "50.0%" });
});

// Every monster's rules, so that any change to any of them shows in review.
test("what the rules say about each monster", async () => {
  const lines = monsters.map((m, i) => {
    const eaten = eating(m);
    const gifts = eaten && Object.entries(eaten.gifts).map(([g, c]) => `${g} ${percent(c)}`);
    return [
      `${i} ${m.id} (${m.name})${respectsElbereth(m) ? "" : ", ignores Elbereth"}`,
      eaten ? [gifts!.length ? `  gives ${gifts!.join(", ")}` : [], ...eaten.effects.map((e) => `  ${e}`)] : "  leaves nothing to eat",
    ]
      .flat(2)
      .join("\n");
  });
  await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("snapshots/monster-rules.txt");
});
