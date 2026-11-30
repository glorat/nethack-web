import { expect, test } from "vitest";
import { comingBackHint, comingBackShare, comingBackTurn } from "../../src/port/coming-back";

test("a game coming back shows how far it has come, in turns", () => {
  const p = { turn: 12345, lastTurn: 31652, saved: false };
  expect(comingBackShare(p)).toBe(39);
  expect(comingBackTurn(p)).toBe(`Turn ${(12345).toLocaleString()} of ${(31652).toLocaleString()}`);
  expect(comingBackShare({ ...p, turn: 0, lastTurn: 0 })).toBe(0);
  expect(comingBackShare({ ...p, turn: 31700 })).toBe(100);
});

test("only a game left by closing the page suggests Save & Quit, and online says it's for this device", () => {
  const closed = { turn: 1, lastTurn: 2, saved: false };
  expect(comingBackHint(closed, false)).toBe("Leave with Save & Quit (S) next time, and your game comes back sooner.");
  expect(comingBackHint(closed, true)).toBe("Leave with Save & Quit (S) next time, and your game comes back sooner on this device.");
  expect(comingBackHint({ ...closed, saved: true }, false)).toBeNull();
  expect(comingBackHint({ ...closed, saved: true }, true)).toBeNull();
});
