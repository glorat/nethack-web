import { expect, test } from "vitest";
import { FX_EVENTS, parseFxSchema } from "../../src/port/fx";
import { Session } from "./harness";

const DIRS: Record<string, [number, number]> = { h: [-1, 0], l: [1, 0], k: [0, -1], j: [0, 1], y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1] };

test("the front end's list of events is the core's", async () => {
  const g = await Session.start();
  const core = Object.fromEntries(
    parseFxSchema(g.fxSchema()).map((e) => [e.name, Object.fromEntries(e.fields.map((f) => [f.name, f.kind]))]),
  );
  expect(core).toEqual(FX_EVENTS);
});

test("fighting a monster to its death reports each to-hit roll and the death", async () => {
  const g = await (await Session.start({ wizard: true })).skipText();
  await g.send("\x07");
  // slow, so it stays beside the hero
  await g.getlin("lichen");
  const { x, y } = g.hero;
  const lichen = "F".charCodeAt(0);
  const [key, [dx, dy]] = Object.entries(DIRS).find(([, [dx, dy]]) => g.cell(x + dx, y + dy)?.ch === lichen)!;
  for (let i = 0; i < 50 && !g.fx.some((e) => e.kind === "death"); i++) {
    await g.send(key);
    if (g.prompt?.kind === "yn") await g.yn("y");
  }

  const swings = g.fx.filter((e) => e.kind === "attack" && e.attacker === 0);
  expect(swings.length).toBeGreaterThan(0);
  for (const swing of swings) {
    if (swing.kind !== "attack") continue;
    expect(swing.sides).toBe(20);
    expect(swing.roll).toBeGreaterThanOrEqual(1);
    expect(swing.roll).toBeLessThanOrEqual(20);
    expect(swing.hit).toBe(swing.roll < swing.tohit);
  }
  const target = (swings[0] as { defender: number }).defender;
  expect(target).toBeGreaterThan(0);
  expect(swings.every((e) => e.kind === "attack" && e.defender === target && e.x === x + dx && e.y === y + dy)).toBe(true);
  const dealt = g.fx.filter((e) => e.kind === "damage" && e.target === target);
  expect(dealt.length).toBeGreaterThan(0);
  expect(dealt.every((e) => e.kind === "damage" && e.amount > 0 && e.x === x + dx && e.y === y + dy && e.seen)).toBe(true);
  expect(g.fx).toContainEqual({ kind: "death", turn: expect.any(Number), mon: target, species: expect.any(Number), x: x + dx, y: y + dy, seen: true });
  expect(g.fx.every((e) => e.turn >= 1)).toBe(true);
});
