import { expect, test } from "vitest";
import { coreFor } from "../../src/port/cores";
import { LEGACY_RULESET } from "../../src/port/rulesets";

const recording = (...lines: string[]) => ["0 nhrec 1", ...lines, "5 session new name:A", "9 T 1 0"].join("\n") + "\n";

test("a recording plays on the core of the ruleset it names", () => {
  expect(coreFor(recording("1 ruleset nethack-5.0.0"))).toBe("nethack-5.0.0");
});

test("a recording naming a ruleset this build lacks, or a ruleset line it can't have, goes to the core that refuses it", () => {
  expect(coreFor(recording("1 ruleset xnethack-9.0.0"))).toBe(LEGACY_RULESET);
  expect(coreFor(recording("1 ruleset nethack-5.0.0", "2 ruleset nethack-5.0.0"))).toBe(LEGACY_RULESET);
  expect(coreFor(recording("1 ruleset Not-A-Ruleset"))).toBe(LEGACY_RULESET);
});
