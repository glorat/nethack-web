import { expect, test } from "vitest";
import { Following } from "../../src/online/follow";

const RECORDING = "1 nhrec 1\n1 k a\n1 k b\n";

test("a batch starting where the recording ends adds its lines", () => {
  const f = new Following(RECORDING);
  expect(f.add([{ id: "0001-0000000004", lines: "1 k c\n1 k d" }])).toEqual(["1 k c", "1 k d"]);
  expect(f.add([{ id: "0001-0000000006", lines: "1 k e" }])).toEqual(["1 k e"]);
});

test("a batch starting before the recording's end adds nothing, even lines past it, as the server leaves it out", () => {
  const f = new Following(RECORDING);
  expect(f.add([{ id: "0001-0000000002", lines: "1 k a\n1 k b" }])).toEqual([]);
  expect(f.add([{ id: "0001-0000000003", lines: "1 k b\n1 k c" }])).toEqual([]);
  expect(f.add([{ id: "0001-0000000004", lines: "1 k c" }])).toEqual(["1 k c"]);
});

test("batches arriving out of order go in by where they start, the later waiting for the earlier", () => {
  const f = new Following(RECORDING);
  expect(f.add([{ id: "0001-0000000006", lines: "1 k e" }])).toEqual([]);
  expect(f.add([{ id: "0001-0000000005", lines: "1 k d" }])).toEqual([]);
  expect(f.add([{ id: "0001-0000000004", lines: "1 k c" }])).toEqual(["1 k c", "1 k d", "1 k e"]);
});

test("of two batches starting at the same line, the first to arrive counts", () => {
  const f = new Following(RECORDING);
  expect(f.add([{ id: "0001-0000000005", lines: "1 k d" }])).toEqual([]);
  expect(f.add([{ id: "0002-0000000005", lines: "2 k x" }])).toEqual([]);
  expect(f.add([{ id: "0001-0000000004", lines: "1 k c" }])).toEqual(["1 k c", "1 k d"]);
});

test("a game resumed as a new generation goes on from where it was", () => {
  const f = new Following(RECORDING);
  expect(f.add([{ id: "0002-0000000004", lines: "2 k c" }])).toEqual(["2 k c"]);
});

test("an empty recording takes its first batch whole", () => {
  const f = new Following("");
  expect(f.add([{ id: "0001-0000000001", lines: "1 nhrec 1\n1 k a" }])).toEqual(["1 nhrec 1", "1 k a"]);
});
