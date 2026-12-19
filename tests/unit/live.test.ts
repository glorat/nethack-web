import { expect, test } from "vitest";
import { ago, countsLine, countsOf, lastSeen, started, stateOf } from "../../src/online/live";
import type { Live, LiveGame } from "../../src/online/server/public-data";

const MIN = 60 * 1000;
const at = Date.UTC(2026, 11, 6, 12);
const game = (seenAgo: number, handle: string | null = null): LiveGame => ({ game: crypto.randomUUID(), handle, startedAt: at - 3 * 60 * MIN, lastSeenAt: at - seenAgo });
const live = (games: LiveGame[]): Live => ({ at, resolutionMs: 6 * MIN, games });
const seen = (...ago: number[]) => live(ago.map((a) => game(a)));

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
  expect(lastSeen(game(5 * MIN), l)).toBe("a few min ago");
  expect(lastSeen(game(6 * MIN), l)).toBe("6 min ago");
  expect(lastSeen(game(3 * 60 * MIN), l)).toBe("3 h ago");
  expect(started(game(0), l)).toBe("3 h ago");
});

test("a game is playing within 10 minutes of a move, idle within the hour, then away, by the server's clock", () => {
  const l = seen();
  expect(stateOf(game(0), l)).toBe("playing");
  expect(stateOf(game(10 * MIN - 1), l)).toBe("playing");
  expect(stateOf(game(10 * MIN), l)).toBe("idle");
  expect(stateOf(game(60 * MIN - 1), l)).toBe("idle");
  expect(stateOf(game(60 * MIN), l)).toBe("away");
  expect(countsOf(seen(MIN, 2 * MIN, 30 * MIN, 5 * 60 * MIN))).toEqual({ playing: 2, idle: 1, away: 1 });
});

test("the counts leave out what there's none of, and say when no one's playing", () => {
  const [playing, idle, away] = [MIN, 30 * MIN, 3 * 60 * MIN];
  expect(countsLine(seen(playing, playing, playing, idle, idle, away))).toBe("3 playing · 2 idle · 1 away");
  expect(countsLine(seen(idle, idle))).toBe("No one's playing right now · 2 idle");
  expect(countsLine(seen(away, away))).toBe("No one's playing right now · 2 away");
  expect(countsLine(seen())).toBe("No one's playing right now");
});
