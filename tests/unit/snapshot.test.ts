import { expect, test } from "vitest";
import { Game } from "../../src/worker/game";
import type { CoreSnapshot } from "../../src/worker/replayer";
import { Snapshots } from "../../src/worker/snapshot";

test("a snapshot keeps all of Game's own state but what is empty or the same at every wait", () => {
  const game = new Game({} as never, {} as never);
  const notKept = ["m", "host", "pending", "mapBatch", "floorTile", "decodeFx"];
  expect(Object.keys(game).sort()).toEqual([...Object.keys(game.snapshot()), ...notKept].sort());
});

const CHUNK = 4096;

/** A snapshot at this recording line whose memory is four chunks, each filled with its byte. */
function snapshot(at: number, bytes: number[], file = "a"): CoreSnapshot {
  const memory = new Uint8Array(bytes.length * CHUNK);
  bytes.forEach((b, i) => memory.fill(b, i * CHUNK, (i + 1) * CHUNK));
  return {
    session: 0,
    start: new Map(),
    name: "shim_nh_poskey",
    args: [],
    core: { memory, stack: 1, data: 2 },
    files: new Map([["level", new TextEncoder().encode(file)]]),
    open: [],
    game: {} as CoreSnapshot["game"],
    host: { at, clock: null, status: {}, closed: false, passed: { full: 0, any: 0 } },
  };
}

test("the snapshot before a turn comes back whole, with its own memory and files", () => {
  const kept = new Snapshots<{ turn: number; line: number }>(10, Infinity, 0);
  kept.add(snapshot(1, [1, 2, 3, 4]), { turn: 1, line: 1 });
  kept.add(snapshot(5, [1, 9, 3, 4], "b"), { turn: 20, line: 5 });
  const line = (e: { line: number }) => e.line;
  const back = kept.before({ turn: 25 }, line)!;
  expect(back.extra.turn).toBe(20);
  expect([...back.snapshot.core.memory.filter((_, i) => i % CHUNK === 0)]).toEqual([1, 9, 3, 4]);
  expect(new TextDecoder().decode(back.snapshot.files.get("level"))).toBe("b");
  expect([...kept.before({ turn: 19 }, line)!.snapshot.core.memory.filter((_, i) => i % CHUNK === 0)]).toEqual([1, 2, 3, 4]);
  expect(kept.before({ line: 0 }, line)).toBeNull();
});

test("past the budget, every other snapshot goes and they are taken twice as far apart", () => {
  // the first holds four chunks; each after it adds one
  const kept = new Snapshots<{ turn: number }>(10, 6 * CHUNK + 100, 0);
  for (let i = 0; i < 3; i++) kept.add(snapshot(i, [1, 2, 3, 10 + i]), { turn: i * 10 });
  expect(kept.wants(30)).toBe(true);
  kept.add(snapshot(3, [1, 2, 3, 13]), { turn: 30 });
  expect(kept.before({ turn: 15 }, () => 0)!.extra.turn).toBe(0);
  expect(kept.before({ turn: 25 }, () => 0)!.extra.turn).toBe(20);
  // 10 from the one at 20, as the one at 30 went
  expect(kept.wants(30)).toBe(false);
  expect(kept.wants(40)).toBe(true);
});
