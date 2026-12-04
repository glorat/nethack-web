import { expect, test } from "vitest";
import { type Floater, floatersFor, StatusFloats, statusFloaters } from "../../src/port/floaters";

const attack = (hit: boolean, x: number, y: number, seen = true) =>
  ({ kind: "attack", turn: 1, attacker: 0, defender: 7, x, y, roll: 12, sides: 20, tohit: 10, hit, seen, ax: x - 1, ay: y, ranged: false, weapon: 0, skill: 0, wclass: 0, bare: true }) as const;
const damage = (target: number, amount: number, x: number, y: number, seen = true) =>
  ({ kind: "damage", turn: 1, target, x, y, amount, seen, adtyp: 0 }) as const;
const middle = () => 0.5;

test("a miss and a monster hurt show as words, and the hero's damage as its amount", () => {
  const floaters = floatersFor([attack(false, 5, 6), attack(true, 5, 6), damage(7, 4, 5, 6), damage(0, 3, 4, 6)], 10, [], 0, middle);
  expect(floaters.map(({ id, text, kind, x, y }) => ({ id, text, kind, x, y }))).toEqual([
    { id: 10, text: "miss", kind: "miss", x: 5, y: 6 },
    { id: 11, text: "hit", kind: "hit", x: 5, y: 6 },
    { id: 12, text: "3", kind: "taken", x: 4, y: 6 },
  ]);
});

test("a floater goes above one that has just risen from its square, whichever update brought it", () => {
  const first = floatersFor([damage(0, 2, 5, 6)], 1, [], 1000, middle);
  const second = floatersFor([damage(0, 3, 5, 6), damage(0, 1, 4, 6)], 2, first, 1100, middle);
  expect([...first, ...second].map((f) => f.stack)).toEqual([0, 1, 0]);
  // by then the first has risen out of the way
  expect(floatersFor([damage(0, 3, 5, 6)], 4, first, 1500, middle)[0].stack).toBe(0);
});

test("stacking stops at a few steps above the square", () => {
  let live: Floater[] = [];
  for (let i = 0; i < 8; i++) live = [...live, ...floatersFor([damage(0, 1, 5, 6)], i, live, 1000, middle)];
  expect(Math.max(...live.map((f) => f.stack))).toBe(4);
});

test("floaters shift a little sideways, by the random number given", () => {
  expect(floatersFor([damage(0, 1, 5, 6)], 1, [], 0, () => 0)[0].shift).toBeCloseTo(-0.3);
  expect(floatersFor([damage(0, 1, 5, 6)], 1, [], 0, middle)[0].shift).toBeCloseTo(0);
});

test("a miss or damage the hero can't spot shows nothing, nor does a square off the map", () => {
  expect(floatersFor([attack(false, 5, 6, false), damage(7, 4, 5, 6, false), damage(7, 4, 0, 0)], 1, [], 0, middle)).toEqual([]);
});

test("a death or an attack that hit shows nothing of its own", () => {
  expect(floatersFor([attack(true, 1, 1), { kind: "death", turn: 1, mon: 7, species: 3, x: 1, y: 1, seen: true, mclass: 100, size: 1 }], 1, [], 0, middle)).toEqual([]);
});

const status = (fields: Record<string, string>) =>
  Object.fromEntries(Object.entries({ BL_TITLE: "Agnes the Stripling", ...fields }).map(([k, text]) => [k, { text, color: 0, percent: 0 }]));
const hero = { x: 9, y: 4 };
const both = { statuses: true, xp: true };
const shown = (floaters: Floater[]) => floaters.map(({ text, kind, severity, x, y }) => ({ text, kind, severity, x, y }));

test("a status the hero gains rises over the hero in its badge's colour, and one that ends rises quieter", () => {
  const before = status({ BL_CONDITION: "BLIND", BL_HUNGER: "" });
  const after = status({ BL_CONDITION: "CONF STONE", BL_HUNGER: "Hungry" });
  expect(shown(statusFloaters(before, after, hero, both, 1, [], 0, middle))).toEqual([
    { text: "Hungry", kind: "status", severity: "caution", x: 9, y: 4 },
    { text: "Confused", kind: "status", severity: "warning", x: 9, y: 4 },
    { text: "Stoning", kind: "status", severity: "danger", x: 9, y: 4 },
    { text: "−Blind", kind: "ended", severity: undefined, x: 9, y: 4 },
  ]);
});

test("hunger and encumbrance going from one state to the next show only the new one", () => {
  const floaters = statusFloaters(status({ BL_HUNGER: "Hungry", BL_CAP: "Burdened" }), status({ BL_HUNGER: "Weak", BL_CAP: "" }), hero, both, 1, [], 0, middle);
  expect(floaters.map((f) => f.text)).toEqual(["Weak", "−Burdened"]);
});

test("experience gained rises as +N XP, and experience lost shows nothing", () => {
  expect(shown(statusFloaters(status({ BL_EXP: "20" }), status({ BL_EXP: "33" }), hero, both, 1, [], 0, middle))).toEqual([
    { text: "+13 XP", kind: "xp", severity: undefined, x: 9, y: 4 },
  ]);
  expect(statusFloaters(status({ BL_EXP: "33" }), status({ BL_EXP: "20" }), hero, both, 1, [], 0, middle)).toEqual([]);
});

test("statuses and experience each show only while the player wants them", () => {
  const before = status({ BL_EXP: "20", BL_CONDITION: "" });
  const after = status({ BL_EXP: "33", BL_CONDITION: "STUN" });
  expect(statusFloaters(before, after, hero, { statuses: false, xp: true }, 1, [], 0, middle).map((f) => f.text)).toEqual(["+13 XP"]);
  expect(statusFloaters(before, after, hero, { statuses: true, xp: false }, 1, [], 0, middle).map((f) => f.text)).toEqual(["Stunned"]);
});

test("the first status of a game shows nothing, as nothing has changed yet", () => {
  expect(statusFloaters({}, status({ BL_EXP: "0", BL_CONDITION: "LEV", BL_HUNGER: "Satiated" }), hero, both, 1, [], 0, middle)).toEqual([]);
});

test("several statuses at once stack up over the hero", () => {
  const floaters = statusFloaters(status({ BL_EXP: "1" }), status({ BL_EXP: "5", BL_CONDITION: "CONF STUN" }), hero, both, 1, [], 0, middle);
  expect(floaters.map((f) => f.stack)).toEqual([0, 1, 2]);
});

test("changes between two points where floaters rise come up together, as where they ended up", () => {
  const floats = new StatusFloats();
  const rise = (s: ReturnType<typeof status>) => {
    const from = floats.float(s);
    return from ? statusFloaters(from, s, hero, both, 1, [], 0, middle).map((f) => f.text) : null;
  };
  expect(rise(status({ BL_EXP: "10", BL_HUNGER: "Hungry", BL_CONDITION: "" }))).toBeNull();
  // a run: the status changed at each step, but floaters rise only where it stopped
  expect(rise(status({ BL_EXP: "22", BL_HUNGER: "Weak", BL_CONDITION: "" }))).toEqual(["+12 XP", "Weak"]);
  // confused and over it again in between: nothing
  expect(rise(status({ BL_EXP: "22", BL_HUNGER: "Weak", BL_CONDITION: "" }))).toEqual([]);
});

test("a status given back rather than seen happening is where later changes count from", () => {
  const floats = new StatusFloats();
  floats.seen(status({ BL_EXP: "500", BL_CONDITION: "LEV" }));
  expect(statusFloaters(floats.float(status({ BL_EXP: "510", BL_CONDITION: "LEV" }))!, status({ BL_EXP: "510", BL_CONDITION: "LEV" }), hero, both, 1, [], 0, middle).map((f) => f.text)).toEqual(["+10 XP"]);
});
