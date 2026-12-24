import { describe, expect, test } from "vitest";
import { Shadow } from "../../src/worker/shadow";
import type { ShadowStatus } from "../../src/protocol";
import { type CoreName, CORES, headlessBoot, Session, until } from "./harness";

/** A shadow given a game's lines as the page gives them, one batch at a time; two cores can't run at once here. */
async function shadowOf(ruleset: CoreName, g: Session, tamper: (line: string) => string = (l) => l) {
  const statuses: ShadowStatus[] = [];
  const shadow = new Shadow((await headlessBoot(ruleset))(() => true), () => undefined, (s) => statuses.push(s));
  if (g.before) shadow.before(g.before);
  for (const { lines, atPrompt } of g.batches) {
    shadow.add(lines.map(tamper), atPrompt);
    await until(() => shadow.idle);
  }
  return statuses;
}


async function quit(g: Session): Promise<void> {
  await g.send("#");
  if (g.prompt?.kind !== "ext_cmd") throw new Error("no extended command prompt");
  await g.answer({ kind: "ext_cmd", index: g.prompt.commands.find((c) => c.name === "quit")!.index });
  while (!g.ended) {
    const p = g.prompt;
    if (p?.kind === "yn") await g.yn(/really quit/i.test(p.query) ? "y" : "n");
    else if (p?.kind === "text") await g.dismiss();
    else if (p?.kind === "menu") await g.answer({ kind: "menu", selection: [] });
    else throw new Error(`unexpected ${JSON.stringify(p)}`);
  }
}


describe.each(CORES)("on the %s core", (ruleset) => {
  const options = { ruleset, pageSeed: 7, seedsVary: true, options: "time", shadowed: true };

  test("a shadow follows a game as it's played, waiting at the end of the lines so far", async () => {
    const g = await (await Session.start(options)).skipText();
    await g.send("s".repeat(25));
    const statuses = await shadowOf(ruleset, g);
    expect(statuses.at(-1)).toMatchObject({ state: "following" });
    expect(statuses.at(-1)!.turn).toBeGreaterThan(20);
  });

  test("a shadow matches a game to its end", async () => {
    const g = await (await Session.start(options)).skipText();
    await g.send("s".repeat(25));
    await quit(g);
    expect((await shadowOf(ruleset, g)).at(-1)).toMatchObject({ state: "ended" });
  });

  test("a shadow matches a game that used the toolbar, cancelled taps and all", async () => {
    const g = await (await Session.start(options)).skipText();
    for (const line of ["search", null, "rest"]) {
      await g.send("#");
      if (g.prompt?.kind !== "ext_cmd") throw new Error("no extended command prompt");
      await g.answer({ kind: "ext_cmd", index: g.prompt.commands.find((c) => c.name === "hereaction")!.index });
      await g.answer({ kind: "getlin", text: line });
    }
    await g.send("s".repeat(5));
    await quit(g);
    expect((await shadowOf(ruleset, g)).at(-1)).toMatchObject({ state: "ended" });
  });

  test("a shadow follows a game that came back, from what its recording held", async () => {
    const first = await (await Session.start(options)).skipText();
    await first.send("s".repeat(12));
    await first.send("S");
    const g = await (await Session.start({ ...options, saves: first.saves() })).skipText();
    await g.send("s".repeat(25));
    expect(g.before).toMatch(/ end save\n$/);
    expect((await shadowOf(ruleset, g)).at(-1)).toMatchObject({ state: "following" });

    const back = await (await Session.start({ ...options, saves: g.persisted, resume: true })).skipText();
    await back.send("s".repeat(5));
    expect(back.batches.flatMap((b) => b.lines).some((l) => / back /.test(l))).toBe(true);
    expect((await shadowOf(ruleset, back)).at(-1)).toMatchObject({ state: "following" });
  });

  test("a shadow says a game with no recording of its start has nothing to follow, not that it went differently", async () => {
    const first = await (await Session.start(options)).skipText();
    await first.send("S");
    const saves = new Map([...first.saves()].filter(([k]) => !k.startsWith("replay/")));
    const g = await (await Session.start({ ...options, saves })).skipText();
    await g.send("s");
    expect((await shadowOf(ruleset, g)).at(-1)).toMatchObject({ state: "unrecorded" });
  });

  test("a shadow doesn't compare files hashed before it started, perhaps on another build", async () => {
    const first = await (await Session.start(options)).skipText();
    await first.send("s".repeat(45));
    await first.send("S");
    const g = await (await Session.start({ ...options, saves: first.saves() })).skipText();
    await g.send("s".repeat(5));
    expect(g.before).toMatch(/^\d+ lv /m);
    g.before = g.before!.replace(/^(\d+ lv) \S+$/gm, `$1 ${"0".repeat(16)}`);
    expect((await shadowOf(ruleset, g)).at(-1)).toMatchObject({ state: "following" });
  });

  test("a shadow says where the game went differently, with its files", async () => {
    const g = await (await Session.start(options)).skipText();
    await g.send("s".repeat(45));
    // the second one, past what the shadow starts with; nothing else can show a difference this slight
    let checks = 0;
    const statuses = await shadowOf(ruleset, g, (l) => (/^\d+ lv /.test(l) && ++checks === 2 ? l.replace(/ [0-9a-f]{16}$/, ` ${"0".repeat(16)}`) : l));
    const last = statuses.at(-1)!;
    expect(last.state).toBe("mismatch");
    expect(last.message).toMatch(/^line \d+ \(lv /);
    expect(Object.keys(last.files!)).toContain("0Tester.0");
  });
});
