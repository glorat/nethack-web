import { expect, test } from "vitest";
import news from "../../src/online/whats-new.yaml";

test("what's new lists each date once, newest first", () => {
  const dates = news.map((g) => g.date);
  expect(dates).toEqual([...new Set(dates)].sort().reverse());
});
