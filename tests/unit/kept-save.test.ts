import { expect, test } from "vitest";
import { type KeptSave, keepSave, keptSave, type SaveStore } from "../../src/online/kept-save";

function memoryStore(): SaveStore & { saves: Map<string, KeptSave> } {
  const saves = new Map<string, KeptSave>();
  return {
    saves,
    put: async (save) => void saves.set(save.game, save),
    take: async (game) => {
      const kept = saves.get(game);
      saves.delete(game);
      return kept;
    },
  };
}

const TEXT = "1 nhrec 1\n2 session new 2026-11-30T00:00:00Z tz=+00:00\n3 end save\n";
const files = () =>
  new Map([
    ["0Tester", new Uint8Array([1, 2, 3])],
    ["xlogfile", new Uint8Array([4])],
    ["replay/abc/000001", new Uint8Array([5])],
  ]);

test("a kept save comes back for the recording it was saved at, without the recording's own files, and only once", async () => {
  const store = memoryStore();
  await keepSave(store, "g1", "core1", TEXT, files());
  expect(await keptSave(store, "g1", "core1", TEXT)).toEqual(
    new Map([
      ["0Tester", new Uint8Array([1, 2, 3])],
      ["xlogfile", new Uint8Array([4])],
    ]),
  );
  expect(await keptSave(store, "g1", "core1", TEXT)).toBeNull();
});

test("a kept save isn't used for another recording, another core or another game, and is dropped once looked for", async () => {
  for (const [game, core, text] of [
    ["g1", "core1", `${TEXT}4 session restore 2026-11-30T00:01:00Z\n5 end save\n`],
    ["g1", "core2", TEXT],
    ["g2", "core1", TEXT],
  ] as const) {
    const store = memoryStore();
    await keepSave(store, "g1", "core1", TEXT, files());
    expect(await keptSave(store, game, core, text)).toBeNull();
    expect(store.saves.has("g1")).toBe(game !== "g1");
  }
});
