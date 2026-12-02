import { expect, test } from "vitest";
import { floatersFor } from "../../src/port/floaters";

const attack = (hit: boolean, x: number, y: number) =>
  ({ kind: "attack", turn: 1, attacker: 0, defender: 7, x, y, roll: 12, sides: 20, tohit: 10, hit }) as const;
const damage = (target: number, amount: number, x: number, y: number) => ({ kind: "damage", turn: 1, target, x, y, amount }) as const;

test("a miss shows as a word, and damage as its amount, coloured by who took it", () => {
  const floaters = floatersFor([attack(false, 5, 6), attack(true, 5, 6), damage(7, 4, 5, 6), damage(0, 3, 4, 6)], 10);
  expect(floaters.map(({ id, text, kind, x, y }) => ({ id, text, kind, x, y }))).toEqual([
    { id: 10, text: "miss", kind: "miss", x: 5, y: 6 },
    { id: 11, text: "4", kind: "dealt", x: 5, y: 6 },
    { id: 12, text: "3", kind: "taken", x: 4, y: 6 },
  ]);
});

test("floaters on the same square stack above one another", () => {
  const floaters = floatersFor([damage(7, 2, 5, 6), damage(7, 3, 5, 6), damage(0, 1, 4, 6)], 1);
  expect(floaters.map((f) => f.stack)).toEqual([0, 1, 0]);
});

test("a death or an attack that hit shows nothing of its own", () => {
  expect(floatersFor([attack(true, 1, 1), { kind: "death", turn: 1, mon: 7, species: 3, x: 1, y: 1, seen: true }], 1)).toEqual([]);
});
