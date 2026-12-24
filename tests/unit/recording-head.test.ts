import { afterEach, expect, test, vi } from "vitest";
import { loadRecording } from "../../src/online/server/public-data";
import { LEGACY_RULESET } from "../../src/port/rulesets";

const serve = (body: string) => vi.stubGlobal("fetch", async () => new Response(body));
afterEach(() => vi.unstubAllGlobals());

test("a watched game is on the ruleset the server names at the head of its recording, before any of it is written", async () => {
  serve(`${JSON.stringify({ game: "g", ruleset: "nethack-5.0.1", uid: "u" })}\n`);
  expect(await loadRecording("g")).toEqual({ uid: "u", ruleset: "nethack-5.0.1", overBudget: false, text: "" });
});

test("a head from a server that names no ruleset is the legacy ruleset's, whatever the recording says", async () => {
  serve(`${JSON.stringify({ game: "g", uid: "u" })}\n1 nhrec 1\n2 ruleset nethack-5.0.1\n`);
  expect(await loadRecording("g")).toMatchObject({ ruleset: LEGACY_RULESET, text: "1 nhrec 1\n2 ruleset nethack-5.0.1\n" });
});
