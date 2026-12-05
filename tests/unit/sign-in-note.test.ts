import { expect, test } from "vitest";
import type { Profile } from "../../src/online/account";
import { estimateScore, NOTE_FROM, NOTED_KEPT, notePlace, ordinal, parseNoted, placeOn, scoreSigns, withNoted } from "../../src/online/sign-in-note";

const anonymous: Profile = { signedIn: false, handle: null, email: null, request: null };
const unverified: Profile = { ...anonymous, email: "a@example.com" };
const signedIn: Profile = { signedIn: true, handle: null, email: "a@example.com", request: null };
const month = [9000, 8000, 7000, 6000, 5000, 4000, 3500, 3000, 2500, 2022, 1900, 1500];

test("a game's place is after every score at least as high", () => {
  expect(placeOn(10_000, month)).toBe(1);
  expect(placeOn(7000, month)).toBe(4);
  expect(placeOn(2023, month)).toBe(10);
  expect(placeOn(2022, month)).toBe(11);
  expect(placeOn(5, [])).toBe(1);
});

test("the note is due once the score would make the month's top 10, from 1,000 points", () => {
  expect(notePlace(2023, month, anonymous)).toBe(10);
  expect(notePlace(2022, month, anonymous)).toBeNull();
  // a short list in the month's first days
  expect(notePlace(NOTE_FROM - 1, [], anonymous)).toBeNull();
  expect(notePlace(NOTE_FROM, [], anonymous)).toBe(1);
});

test("the note is for a player whose games show as Anonymous, and never one with a handle", () => {
  expect(notePlace(9500, month, unverified)).toBe(1);
  expect(notePlace(9500, month, signedIn)).toBe(1);
  expect(notePlace(9500, month, { ...signedIn, handle: "Rorschach" })).toBeNull();
});

test("places read as ordinals", () => {
  expect([1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 23].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "10th", "11th", "12th", "13th", "21st", "22nd", "23rd"]);
});

test("each game's note is remembered apart, the latest kept", () => {
  let noted = withNoted([], "a", "dismissed");
  noted = withNoted(noted, "b", "shown");
  expect(parseNoted(JSON.stringify(noted))).toEqual([["a", "dismissed"], ["b", "shown"]]);
  // a game noted again moves to the end
  expect(withNoted(noted, "a", "shown")).toEqual([["b", "shown"], ["a", "shown"]]);
  for (let i = 0; i < NOTED_KEPT; i++) noted = withNoted(noted, `g${i}`, "shown");
  expect(noted).toHaveLength(NOTED_KEPT);
  expect(noted.some(([g]) => g === "a")).toBe(false);
});

test("anything else read back is no notes", () => {
  expect(parseNoted(null)).toEqual([]);
  expect(parseNoted("{")).toEqual([]);
  expect(parseNoted(JSON.stringify({ game: "g1", state: "dismissed" }))).toEqual([]);
  expect(parseNoted(JSON.stringify([["g1", "gone"], ["g2", "shown"]]))).toEqual([["g2", "shown"]]);
});

test("the status line's experience points and depth read as numbers, and nothing else does", () => {
  const field = (text: string) => ({ text });
  expect(scoreSigns({ BL_EXP: field("1234"), BL_LEVELDESC: field("Dlvl:12") })).toEqual({ exp: 1234, depth: 12 });
  // the Quest's home, Fort Ludios and the Planes give no depth
  expect(scoreSigns({ BL_EXP: field("0"), BL_LEVELDESC: field("Home 1") })).toEqual({ exp: 0 });
  expect(scoreSigns({})).toEqual({});
});

test("the score is estimated as the core counts experience and depth", () => {
  expect(estimateScore({ exp: 0, depth: 1 })).toBe(0);
  expect(estimateScore({ exp: 250, depth: 10 })).toBe(1000 + 450);
  // past level 20, 1,000 more for each, up to 10,000
  expect(estimateScore({ exp: 0, depth: 25 })).toBe(1200 + 5000);
  expect(estimateScore({ exp: 0, depth: 45 })).toBe(2200 + 10000);
});
