import { expect, test } from "vitest";
import { Following } from "../../src/online/follow";

const RECORDING = "1 nhrec 1\n1 k a\n1 k b\n";

test("a batch starting where the recording ends adds its lines", () => {
  const f = new Following(RECORDING);
  expect(f.add([{ id: "0001-0000000004", lines: "1 k c\n1 k d" }])).toEqual({ lines: ["1 k c", "1 k d"] });
  expect(f.text).toBe("1 nhrec 1\n1 k a\n1 k b\n1 k c\n1 k d\n");
});

test("a batch the recording already holds changes nothing", () => {
  const f = new Following(RECORDING);
  expect(f.add([{ id: "0001-0000000002", lines: "1 k a\n1 k b" }])).toBeNull();
  expect(f.text).toBe(RECORDING);
});

test("a batch that reaches past the end adds only what's new", () => {
  const f = new Following(RECORDING);
  expect(f.add([{ id: "0001-0000000003", lines: "1 k b\n1 k c" }])).toEqual({ lines: ["1 k c"] });
});

test("batches arriving out of order go in by ID, the later waiting for the earlier", () => {
  const f = new Following(RECORDING);
  expect(f.add([{ id: "0001-0000000005", lines: "1 k d" }])).toBeNull();
  expect(f.add([{ id: "0001-0000000004", lines: "1 k c" }])).toEqual({ lines: ["1 k c", "1 k d"] });
});

test("a cut back's new generation replaces the recording from its first line, and the replay starts again", () => {
  const f = new Following(RECORDING);
  expect(f.add([{ id: "0002-0000000002", lines: "2 k x" }])).toEqual({ text: "1 nhrec 1\n2 k x\n" });
  // the old generation's batches, late, change nothing
  expect(f.add([{ id: "0001-0000000004", lines: "1 k c" }])).toBeNull();
  expect(f.add([{ id: "0002-0000000003", lines: "2 k y" }])).toEqual({ lines: ["2 k y"] });
});

test("a newer generation that ends up the same as what's here changes nothing", () => {
  const f = new Following(RECORDING);
  expect(f.add([{ id: "0002-0000000003", lines: "1 k b" }])).toBeNull();
});

test("an empty recording takes its first batch whole", () => {
  const f = new Following("");
  expect(f.add([{ id: "0001-0000000001", lines: "1 nhrec 1\n1 k a" }])).toEqual({ lines: ["1 nhrec 1", "1 k a"] });
});
