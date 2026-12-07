import { expect, test } from "vitest";
import { NEWS, newsProblems, unseenNews } from "../../src/online/whats-new";

test("the list of what's new has dated groups, newest first, each with its changes", () => {
  expect(newsProblems(NEWS)).toEqual([]);
});

test("a group out of order, a date that isn't a quoted day, and an empty change are each found", () => {
  expect(newsProblems([{ date: "2026-12-04", changes: ["a"] }, { date: "2026-12-05", changes: ["b"] }])).toEqual(["group 1: 2026-12-05 isn't older than the group before it"]);
  expect(newsProblems([{ date: "2026-12-04", changes: ["a"] }, { date: "2026-12-04", changes: ["b"] }])).toHaveLength(1);
  expect(newsProblems([{ date: new Date("2026-12-04"), changes: ["a"] }])).toHaveLength(1);
  expect(newsProblems([{ date: "2026-12-04", changes: [] }])).toEqual(["group 0: no changes"]);
  expect(newsProblems([{ date: "2026-12-04", changes: ["a", " "] }])).toEqual(["group 0, change 1: empty or not text"]);
  expect(newsProblems([])).toHaveLength(1);
});

const news = [
  { date: "2026-12-07", changes: ["newest"] },
  { date: "2026-12-05", changes: ["older"] },
];

test("a returning player sees the newest group until they close it, and again once a newer one comes", () => {
  expect(unseenNews(news, null, true)).toBe(news[0]);
  expect(unseenNews(news, "2026-12-05", true)).toBe(news[0]);
  expect(unseenNews(news, "2026-12-07", true)).toBeNull();
  expect(unseenNews(news.slice(1), "2026-12-07", true)).toBeNull();
});

test("a first visit sees nothing new", () => {
  expect(unseenNews(news, null, false)).toBeNull();
  expect(unseenNews([], null, true)).toBeNull();
});
