import { expect, test } from "vitest";
import { boardFile, periodOf, periodStart } from "../../src/port/high-scores";

test("a period starts at midnight UTC, at the start of the month or the day, whatever the time zone", () => {
  const now = new Date("2026-11-30T03:15:00.000Z");
  expect(periodStart("all", now)).toBeNull();
  expect(periodStart("month", now)?.toISOString()).toBe("2026-11-01T00:00:00.000Z");
  expect(periodStart("today", now)?.toISOString()).toBe("2026-11-30T00:00:00.000Z");
  expect(periodStart("month", new Date("2027-01-01T00:00:00.000Z"))?.toISOString()).toBe("2027-01-01T00:00:00.000Z");
});

test("an address names a period by its when, and anything else is all time", () => {
  expect([periodOf("month"), periodOf("today"), periodOf(undefined), periodOf("year")]).toEqual(["month", "today", "all", "all"]);
  expect([boardFile("all"), boardFile("month"), boardFile("today")]).toEqual(["leaderboard.json", "leaderboard/month.json", "leaderboard/today.json"]);
});
