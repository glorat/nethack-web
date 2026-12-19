import { expect, test } from "vitest";
import { goingOn } from "../../src/online/follow";

test("a batch starting where the recording ends adds its lines, and the next goes on from them", () => {
  expect(goingOn([{ id: "0001-0000000004", lines: "1 k c\n1 k d" }, { id: "0001-0000000006", lines: "1 k e" }], 3)).toEqual({ lines: ["1 k c", "1 k d", "1 k e"], end: 6 });
});

test("a batch starting before the recording's end adds nothing, even lines past it, as the server leaves it out", () => {
  expect(goingOn([{ id: "0001-0000000003", lines: "1 k b\n1 k c" }, { id: "0001-0000000004", lines: "1 k c" }], 3)).toEqual({ lines: ["1 k c"], end: 4 });
});

test("a batch after a gap adds nothing until the batch before it is there", () => {
  expect(goingOn([{ id: "0001-0000000005", lines: "1 k d" }], 3)).toEqual({ lines: [], end: 3 });
  expect(goingOn([{ id: "0001-0000000004", lines: "1 k c" }, { id: "0001-0000000005", lines: "1 k d" }], 3)).toEqual({ lines: ["1 k c", "1 k d"], end: 5 });
});

test("an empty recording takes its first batch whole", () => {
  expect(goingOn([{ id: "0001-0000000001", lines: "1 nhrec 1\n1 k a" }], 0)).toEqual({ lines: ["1 nhrec 1", "1 k a"], end: 2 });
});
