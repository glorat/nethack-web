import { expect, test } from "vitest";
import { ago, countsLine, lastSeen, started } from "../../src/online/live";
import type { Live, LiveGame } from "../../src/online/server/public-data";

const MIN = 60 * 1000;
const at = Date.UTC(2026, 11, 6, 12);
const game = (state: LiveGame["state"], seenAgo: number, handle: string | null = null): LiveGame => ({ handle, state, startedAt: at - 3 * 60 * MIN, lastSeenAt: at - seenAgo });
const live = (games: LiveGame[], counts = { playing: 0, idle: 0, away: 0 }): Live => ({ at, resolutionMs: 6 * MIN, counts, players: 1, games });

test("how long ago reads in minutes, then hours, then days", () => {
  expect(ago(30 * 1000)).toBe("just now");
  expect(ago(8 * MIN)).toBe("8 min ago");
  expect(ago(59 * MIN)).toBe("59 min ago");
  expect(ago(60 * MIN)).toBe("1 h ago");
  expect(ago(23 * 60 * MIN)).toBe("23 h ago");
  expect(ago(25 * 60 * MIN)).toBe("a day ago");
  expect(ago(50 * 60 * MIN)).toBe("2 days ago");
});

test("a game seen within what the server can tell apart reads as just played, by the server's clock", () => {
  const l = live([]);
  expect(lastSeen(game("playing", 5 * MIN), l)).toBe("a few min ago");
  expect(lastSeen(game("playing", 6 * MIN), l)).toBe("6 min ago");
  expect(lastSeen(game("away", 3 * 60 * MIN), l)).toBe("3 h ago");
  expect(started(game("away", 0), l)).toBe("3 h ago");
});

test("the counts leave out what there's none of, and say when no one's playing", () => {
  expect(countsLine(live([], { playing: 3, idle: 2, away: 7 }))).toBe("3 playing · 2 idle · 7 away");
  expect(countsLine(live([], { playing: 0, idle: 2, away: 0 }))).toBe("No one's playing right now · 2 idle");
  expect(countsLine(live([], { playing: 0, idle: 0, away: 2 }))).toBe("No one's playing right now · 2 away");
  expect(countsLine(live([]))).toBe("No one's playing right now");
});
