import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { keepLastPlayer, lastPlayer, samePlayer } from "../../src/online/last-player";

let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

test("the last player reads back as kept, without their email or a handle request, and is gone once forgotten", () => {
  expect(lastPlayer()).toBeNull();
  keepLastPlayer({ signedIn: true, handle: "Lf", email: "lf@example.com", request: { handle: "Lg", outcome: "taken" } });
  expect([...stored.values()].join()).not.toContain("lf@example.com");
  expect(lastPlayer()).toEqual({ signedIn: true, handle: "Lf", email: null, request: null });
  keepLastPlayer(null);
  expect(lastPlayer()).toBeNull();
});

test("anything else kept under its name reads as no one", () => {
  for (const text of ["{", "3", "null", '{"signedIn":"yes","handle":null}', '{"signedIn":true,"handle":5}', '{"signedIn":true}']) {
    stored.set("nethack-web.lastPlayer", text);
    expect(lastPlayer()).toBeNull();
  }
});

test("a browser that keeps nothing has no last player, and keeping one doesn't throw", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
    removeItem: () => {
      throw new Error("denied");
    },
  });
  expect(lastPlayer()).toBeNull();
  expect(() => keepLastPlayer({ signedIn: false, handle: null, email: null, request: null })).not.toThrow();
});

test("a player is the same one as before while signed in or out alike, and when granted a handle they hadn't", () => {
  const anonymous = { signedIn: false, handle: null };
  const unnamed = { signedIn: true, handle: null };
  const named = { signedIn: true, handle: "Lf" };
  expect(samePlayer(anonymous, anonymous)).toBe(true);
  expect(samePlayer(unnamed, named)).toBe(true);
  expect(samePlayer(named, named)).toBe(true);
  expect(samePlayer(null, named)).toBe(false);
  expect(samePlayer(anonymous, named)).toBe(false);
  expect(samePlayer(named, { signedIn: true, handle: "Lg" })).toBe(false);
  expect(samePlayer(named, unnamed)).toBe(false);
});
