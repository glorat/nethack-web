import { expect, test } from "vitest";
import { heroAura } from "../../src/port/aura";

const none = { head: null, tint: null, glow: false, air: false };

test("a status with no aura shows none", () => {
  expect(heroAura([])).toBeNull();
  expect(heroAura(["BLIND", "HALLU", "DEAF", "RIDE"])).toBeNull();
});

test("only the worst of the statuses over the head shows, helpless before staggering before muddled", () => {
  expect(heroAura(["CONF"])).toEqual({ ...none, head: "confused" });
  expect(heroAura(["CONF", "STUN"])).toEqual({ ...none, head: "stunned" });
  expect(heroAura(["STUN", "SLEEPING"])).toEqual({ ...none, head: "asleep" });
  expect(heroAura(["UNCONSC"])).toEqual({ ...none, head: "asleep" });
});

test("the hero takes the colour of the worst status, the quickest deadly one first", () => {
  expect(heroAura(["PARLYZ"])).toEqual({ ...none, tint: "paralyzed" });
  expect(heroAura(["TERMILL"])).toEqual({ ...none, tint: "sick" });
  expect(heroAura(["FOODPOIS"])).toEqual({ ...none, tint: "sick" });
  expect(heroAura(["PARLYZ", "FOODPOIS"])).toEqual({ ...none, tint: "sick" });
  expect(heroAura(["FOODPOIS", "SLIME"])).toEqual({ ...none, tint: "slimed" });
  expect(heroAura(["SLIME", "STONE", "PARLYZ"])).toEqual({ ...none, tint: "stoning" });
});

test("levitating and flying both show on the floor below", () => {
  expect(heroAura(["LEV"])).toEqual({ ...none, air: true });
  expect(heroAura(["FLY"])).toEqual({ ...none, air: true });
});

test("the rest show beside the colour and whatever is over the head", () => {
  expect(heroAura(["GLOWHANDS"])).toEqual({ ...none, glow: true });
  expect(heroAura(["GLOWHANDS", "CONF", "SLIME", "LEV"])).toEqual({ head: "confused", tint: "slimed", glow: true, air: true });
});
