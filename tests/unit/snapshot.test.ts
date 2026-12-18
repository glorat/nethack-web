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

/** A snapshot at this recording line whose memory is chunks, each filled with its byte. */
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
  const kept = new Snapshots<{ turn: number; line: number }>(10);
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

test("a snapshot is wanted only as far from those kept as the spacing", () => {
  const kept = new Snapshots<{ turn: number }>(10);
  expect(kept.wants(5)).toBe(true);
  kept.add(snapshot(1, [1]), { turn: 5 });
  expect(kept.wants(14)).toBe(false);
  expect(kept.wants(15)).toBe(true);
});

test("widening the spacing drops those now too near the one kept before, and wants none nearer", () => {
  const kept = new Snapshots<{ turn: number; line: number }>(10);
  for (const turn of [0, 10, 20, 30, 40]) kept.add(snapshot(turn + 1, [turn]), { turn, line: turn + 1 });
  kept.widen(20);
  const line = (e: { line: number }) => e.line;
  expect([1, 11, 21, 31, 41].map((to) => kept.before({ turn: to }, line)?.extra.turn)).toEqual([0, 0, 20, 20, 40]);
  expect(kept.wants(55)).toBe(false);
  expect(kept.wants(60)).toBe(true);
});
