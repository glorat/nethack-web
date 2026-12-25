import { expect, test } from "vitest";
import { rulesetOf } from "../../src/port/recording";
import { DEFAULT_RULESET, OFFERED_RULESETS } from "../../src/port/offered-rulesets";
import { RULESET_ID } from "../../src/port/rulesets";
import { bootOn, parseRecording, replay, ReplayError } from "../../src/worker/replayer";
import { headlessBoot, replayRecording, Session } from "./harness";

/** A short game, quit at once. */
async function quitGame(): Promise<string> {
  const g = await (await Session.start({ pageSeed: 7, options: "time" })).skipText();
  await g.send("s".repeat(10));
  await g.send("#");
  if (g.prompt?.kind !== "ext_cmd") throw new Error("no extended command prompt");
  await g.answer({ kind: "ext_cmd", index: g.prompt.commands.find((c) => c.name === "quit")!.index });
  while (!g.ended) {
    const p = g.prompt;
    if (p?.kind === "yn") await g.yn(/really quit/i.test(p.query) ? "y" : "n");
    else if (p?.kind === "text") await g.dismiss();
    else throw new Error(`unexpected ${JSON.stringify(p)}`);
  }
  return g.recording!;
}

const naming = (text: string, ruleset: string) => text.replace(/^(\d+) ruleset \S+$/m, `$1 ruleset ${ruleset}`);
/** As recordings were before they named their ruleset. */
const unnamed = (text: string) => text.replace(/^\d+ ruleset \S+\n/m, "");

test("a recording naming the core's ruleset replays as one naming none", async () => {
  const text = await quitGame();
  const plain = await replayRecording(unnamed(text));
  const named = await replayRecording(text);
  expect(plain.error).toBeNull();
  expect(named.error).toBeNull();
  expect(named.state).toEqual(plain.state);
});

test("a recording of another ruleset, known or not, is refused at its ruleset line", async () => {
  const text = await quitGame();
  for (const other of ["nethack-5.0.1", "xnethack-9.0.0"]) {
    const { error, events } = await replayRecording(naming(text, other));
    expect(error).toBeInstanceOf(ReplayError);
    expect(error!.message).toMatch(/^line 2\b/);
    expect(error!.message).toContain(other);
    expect(events).toEqual([]);
  }
});

test("a recording naming no ruleset is nethack-5.0.0's, which another ruleset's core refuses", async () => {
  const text = unnamed(await quitGame());
  const boot = (await headlessBoot())(() => true);
  let booted = false;
  const posted: unknown[] = [];
  const elsewhere = bootOn("nethack-5.0.1", (session, files, host) => {
    booted = true;
    return boot(session, files, host);
  });
  const replayed = replay(text, elsewhere, { post: (events) => posted.push(...events), pace: () => Promise.resolve(), delay: () => Promise.resolve() });
  await expect(replayed).rejects.toBeInstanceOf(ReplayError);
  await expect(replayed).rejects.toThrow(/nethack-5\.0\.0/);
  expect(booted).toBe(false);
  expect(posted).toEqual([]);
});

const head = '1 nhrec 1\n2 ruleset nethack-5.0.1\n3 session new 2026-01-26T12:00:00.000Z tz=+00:00\n4 opt "name:A"\n5 rc ""\n6 k 108\n';

test("a recording gives the ruleset it names, and nethack-5.0.0 when it names none", () => {
  expect(parseRecording(head).ruleset).toBe("nethack-5.0.1");
  expect(rulesetOf(head)).toBe("nethack-5.0.1");
  const none = head.replace(/^2 ruleset .*\n/m, "");
  expect(parseRecording(none).ruleset).toBe("nethack-5.0.0");
  expect(rulesetOf(none)).toBe("nethack-5.0.0");
});

test("a ruleset line that's malformed, repeated or after the game's start fails the recording before any replay", () => {
  const cases: [string, RegExp][] = [
    [head.replace("ruleset nethack-5.0.1", "ruleset 5.0.1"), /line 2 names no ruleset: 5\.0\.1/],
    [head.replace("ruleset nethack-5.0.1", "ruleset"), /line 2 names no ruleset/],
    [head.replace("ruleset nethack-5.0.1", "ruleset nethack-5.0.1 extra"), /line 2 names no ruleset/],
    [head.replace("2 ruleset nethack-5.0.1\n", "2 ruleset nethack-5.0.1\n2 ruleset nethack-5.0.1\n"), /line 3 names the ruleset again/],
    [`${head}7 ruleset nethack-5.0.1\n`, /line 7 names the ruleset after the game started/],
    [head.replace("2 ruleset nethack-5.0.1\n", "").replace("6 k 108", "6 ruleset nethack-5.0.1"), /line 5 names the ruleset after the game started/],
  ];
  for (const [text, error] of cases) {
    expect(() => parseRecording(text)).toThrow(error);
    expect(() => rulesetOf(text)).toThrow(error);
  }
});

test("a ruleset id is a variant and its release's three-part version", () => {
  for (const id of ["nethack-5.0.0", "nethack-5.0.1", "xnethack-9.0.0", "nethack-10.12.3"]) expect(RULESET_ID.test(id)).toBe(true);
  for (const id of ["NetHack-5.0.0", "nethack-5.0.0-2", "5.0.0", "nethack-5.0", "nethack", "nethack-5.0.0.1", ""]) expect(RULESET_ID.test(id)).toBe(false);
});

test("a new game's default is one of the rulesets a player may choose", () => {
  expect(OFFERED_RULESETS).toContain(DEFAULT_RULESET);
});
