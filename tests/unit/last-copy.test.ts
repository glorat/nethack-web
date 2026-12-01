import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { forgetOwnCopies, keepCopy, lastCopy } from "../../src/online/last-copy";

let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

test("a list reads back as kept, and anything but a list reads as none", () => {
  expect(lastCopy("leaderboard")).toBeUndefined();
  keepCopy("leaderboard", [{ points: 1 }]);
  expect(lastCopy("leaderboard")).toEqual([{ points: 1 }]);
  stored.set("nethack-web.lastCopy.1.achievements", '{"not":"a list"}');
  expect(lastCopy("achievements")).toBeUndefined();
  stored.set("nethack-web.lastCopy.1.achievements", "not json");
  expect(lastCopy("achievements")).toBeUndefined();
});

test("forgetting the player's own lists keeps everyone's boards", () => {
  for (const name of ["leaderboard", "achievements", "finished-games", "board-all", "board-month"]) keepCopy(name, [name]);
  forgetOwnCopies();
  expect(["leaderboard", "achievements", "finished-games", "board-all", "board-month"].map((name) => lastCopy(name) !== undefined)).toEqual([false, false, false, true, true]);
});
