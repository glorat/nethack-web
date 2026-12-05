import { expect, test } from "vitest";
import { heroAura } from "../../src/port/aura";

const none = { head: null, picture: null, glow: false, air: false, slime: false, sick: false };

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

test("only the worse of the changes to the hero's picture shows, turning to stone before paralysed", () => {
  expect(heroAura(["PARLYZ"])).toEqual({ ...none, picture: "paralyzed" });
  expect(heroAura(["PARLYZ", "STONE"])).toEqual({ ...none, picture: "stoning" });
});

test("levitating and flying both stir the air, and both kinds of sickness bubble", () => {
  expect(heroAura(["LEV"])).toEqual({ ...none, air: true });
  expect(heroAura(["FLY"])).toEqual({ ...none, air: true });
  expect(heroAura(["TERMILL"])).toEqual({ ...none, sick: true });
  expect(heroAura(["FOODPOIS"])).toEqual({ ...none, sick: true });
});

test("the rest show beside whatever is over the head", () => {
  expect(heroAura(["GLOWHANDS"])).toEqual({ ...none, glow: true });
  expect(heroAura(["GLOWHANDS", "CONF", "SLIME", "LEV", "STONE"])).toEqual({ head: "confused", picture: "stoning", glow: true, air: true, slime: true, sick: false });
});
