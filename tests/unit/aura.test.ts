import { expect, test } from "vitest";
import { heroAura } from "../../src/port/aura";

test("a status with no aura shows none", () => {
  expect(heroAura([])).toBeNull();
  expect(heroAura(["BLIND", "HALLU", "LEV", "STONE"])).toBeNull();
});

test("only the worst of the statuses over the head shows, helpless before staggering before muddled", () => {
  expect(heroAura(["CONF"])).toEqual({ head: "confused", glow: false });
  expect(heroAura(["CONF", "STUN"])).toEqual({ head: "stunned", glow: false });
  expect(heroAura(["STUN", "SLEEPING"])).toEqual({ head: "asleep", glow: false });
  expect(heroAura(["UNCONSC"])).toEqual({ head: "asleep", glow: false });
});

test("glowing hands show beside whatever is over the head", () => {
  expect(heroAura(["GLOWHANDS"])).toEqual({ head: null, glow: true });
  expect(heroAura(["GLOWHANDS", "CONF"])).toEqual({ head: "confused", glow: true });
});
