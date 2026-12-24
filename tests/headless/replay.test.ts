import { expect, test } from "vitest";
import { CORES, replayCore, replayRecording, Session } from "./harness";
import { sameCheck } from "../../src/worker/replayer";
import { lastTurnIn } from "../../src/port/recording";

async function quit(g: Session): Promise<void> {
  await g.send("#");
  if (g.prompt?.kind !== "ext_cmd") throw new Error("no extended command prompt");
  await g.answer({ kind: "ext_cmd", index: g.prompt.commands.find((c) => c.name === "quit")!.index });
  while (!g.ended) {
    const p = g.prompt;
    if (p?.kind === "yn") await g.yn(/really quit/i.test(p.query) ? "y" : "n");
    else if (p?.kind === "text") await g.dismiss();
    else throw new Error(`unexpected ${JSON.stringify(p)}`);
  }
}

/** A few dozen turns of moving about, searching and looking through menus. */
async function play(g: Session): Promise<void> {
  await g.send("s".repeat(25));
  await g.send("hhjjkkll");
  await g.send("i");
  while (g.prompt && g.prompt.kind !== "poskey") await (g.prompt.kind === "text" ? g.dismiss() : g.answer({ kind: "menu", selection: [] }));
  await g.send("s".repeat(10));
}

const messages = (s: { messages: { text: string }[] }) => s.messages.map((m) => m.text);

test("a finished game replays to its end, every check matching", async () => {
  const g = await (await Session.start({ pageSeed: 7, options: "time" })).skipText();
  await play(g);
  await quit(g);
  expect(g.recording).toMatch(/ = \d+ @\d+,\d+ -?\d+ \{/);

  const replayed = await replayRecording(g.recording!);
  expect(replayed.error).toBeNull();
  expect(messages(replayed.state)).toEqual(messages(g.state));
  expect(replayed.state.status).toEqual(g.state.status);
});

test("a game saved, restored, left open and brought back replays through all of it", async () => {
  const first = await (await Session.start({ pageSeed: 7, options: "time" })).skipText();
  await play(first);
  await first.send("S");

  const second = await (await Session.start({ saves: first.saves(), pageSeed: 7, options: "time" })).skipText();
  await play(second);

  const third = await (await Session.start({ saves: second.persisted, pageSeed: 7, options: "time", resume: true })).skipText();
  await play(third);
  await quit(third);
  const text = third.recording!;
  expect(text).toMatch(/ session restore /);
  expect(text).toMatch(/ back /);

  const replayed = await replayRecording(text);
  expect(replayed.error).toBeNull();
  // the replay shows all three sessions, the last game only its own
  expect(messages(replayed.state).slice(-messages(third.state).length)).toEqual(messages(third.state));
  expect(replayed.state.status).toEqual(third.state.status);
});

test("a game brought back tells each turn its replay reaches, up to where it was left", async () => {
  const first = await (await Session.start({ pageSeed: 7, options: "time" })).skipText();
  await play(first);
  const left = lastTurnIn(first.recorded.join("\n"))!;

  const back = await (await Session.start({ saves: first.persisted, pageSeed: 7, options: "time", resume: true })).skipText();
  expect(back.cameBackThrough.length).toBeGreaterThan(10);
  expect(back.cameBackThrough).toEqual([...back.cameBackThrough].sort((a, b) => a - b));
  expect(back.cameBackThrough.at(-1)).toBe(left);
});

test("a recording that was changed is caught where the game goes differently", async () => {
  const g = await (await Session.start({ pageSeed: 7, options: "time" })).skipText();
  await play(g);
  await quit(g);
  // different seeds make a different level, which the moves then go differently in
  const tampered = g.recording!.replace(/^(\d+) seed 7$/gm, "$1 seed 8");

  const replayed = await replayRecording(tampered);
  expect(replayed.error?.message).toMatch(/^line \d+ /);
});

test("an answer that can't be read is reported at its own line", async () => {
  const g = await (await Session.start({ pageSeed: 7 })).skipText();
  await g.send("s");
  await quit(g);
  const line = g.recording!.split("\n").find((l) => / y "y"$/.test(l))!;
  const replayed = await replayRecording(g.recording!.replace(line, line.replace(/y "y"$/, "y zz")));
  expect(replayed.error?.message).toMatch(new RegExp(`^line ${g.recording!.split("\n").indexOf(line) + 1} \\(y zz\\)`));
});

const WIDE = "the core cuts times to 32 bits in places, so it would play one before 1970 or after 03:14:07 UTC on 19 January 2038 as another";
const WHOLE = "a time is a whole number of seconds";

test.each([
  ["a click with no such button", / k \d+$/, "c 1 1 3", "there's no mouse button 3"],
  ["a time after 03:14:07 UTC on 19 January 2038", / now \d+$/, "now 2147483648", WIDE],
  ["a time before 1970", / now \d+$/, "now -1", WIDE],
  ["a time in part of a second", / now \d+$/, "now 1.5", WHOLE],
  ["a time that isn't a number", / now \d+$/, "now abc", WHOLE],
])("%s stops the replay at its own line", async (_, replaced, forged, why) => {
  const g = await (await Session.start({ pageSeed: 7 })).skipText();
  await g.send("s");
  await quit(g);
  const lines = g.recording!.split("\n");
  const at = lines.findIndex((l) => replaced.test(l));
  lines[at] = `${lines[at].split(" ")[0]} ${forged}`;
  expect((await replayRecording(lines.join("\n"))).error?.message).toBe(`line ${at + 1} (${forged}): ${why}`);
});

test.each([
  ["2147483647", null],
  ["2147483648", WIDE],
])("a time of %s no clock read takes is checked where it's skipped", async (time, why) => {
  const g = await (await Session.start({ pageSeed: 7 })).skipText();
  await g.send("s");
  await quit(g);
  const lines = g.recording!.split("\n");
  // the core reads no clock just before a key, so a time there is only skipped
  const at = lines.findIndex((l) => / k \d+$/.test(l));
  lines.splice(at, 0, `${lines[at].split(" ")[0]} now ${time}`);
  const replayed = await replayRecording(lines.join("\n"));
  expect(replayed.error?.message ?? null).toBe(why && `line ${at + 1} (now ${time}): ${why}`);
});

test("a time the core reads before any is recorded is checked, wherever it is", async () => {
  const g = await (await Session.start({ pageSeed: 7 })).skipText();
  await g.send("s");
  await quit(g);
  // with no time to take, the core's reads get the session's first, here after the end where nothing else reads it
  const lines = g.recording!.split("\n").filter((l) => !/ now /.test(l));
  const end = lines.findIndex((l) => / end over$/.test(l));
  lines.splice(end + 1, 0, `${lines[end].split(" ")[0]} now 2147483648`);
  expect((await replayRecording(lines.join("\n"))).error?.message).toBe(`line ${end + 2} (now 2147483648): ${WIDE}`);
});

test("a key of 0 at a command replays", async () => {
  const g = await (await Session.start({ pageSeed: 7 })).skipText();
  await g.send("s");
  await quit(g);
  const lines = g.recording!.split("\n");
  const at = lines.findIndex((l) => / k \d+$/.test(l));
  lines.splice(at, 0, `${lines[at].split(" ")[0]} k 0`);
  expect((await replayRecording(lines.join("\n"))).error).toBeNull();
});

test("a key of 0 at a position prompt replays as the live game played it", async () => {
  const g = await (await Session.start({ pageSeed: 7 })).skipText();
  // ; to look, then < to jump to a staircase, which leaves the core's getpos with a stale button
  await g.send(";<.");
  while (g.prompt && g.prompt.kind !== "poskey") await g.dismiss();
  await quit(g);
  const lines = g.recording!.split("\n");
  const at = lines.findIndex((l) => / k 46$/.test(l));
  lines[at] = `${lines[at].split(" ")[0]} k 0`;
  const replayed = await replayRecording(lines.join("\n"));
  expect(replayed.error).toBeNull();
  expect(messages(replayed.state)).toEqual(messages(g.state));
});

test.each([
  ["1.5", "1"],
  ["4294967297", "1"],
  ["2.5", "2"],
  ["4294967298", "2"],
])("a click on the hero with button %s plays as button %s, which the core is given cut to a whole number in 32 bits", async (button, like) => {
  const g = await (await Session.start({ pageSeed: 7 })).skipText();
  await g.send("s");
  await quit(g);
  const clicked = async (b: string) => {
    const lines = g.recording!.split("\n");
    const at = lines.findIndex((l) => / k \d+$/.test(l));
    const [, x, y] = /@(\d+),(\d+)/.exec(lines.find((l) => / = /.test(l))!)!;
    lines.splice(at, 0, `${lines[at].split(" ")[0]} c ${x} ${y} ${b}`);
    return (await replayRecording(lines.join("\n"))).error?.message.replace(/\(c [^)]*\)/, "") ?? null;
  };
  expect(await clicked(button)).toBe(await clicked(like));
});

test("an answer lost from the middle of a recording is caught", async () => {
  const g = await (await Session.start({ pageSeed: 7 })).skipText();
  await g.send("s");
  await quit(g);
  const lines = g.recording!.split("\n");
  lines.splice(lines.findIndex((l) => / uuid /.test(l)), 1);
  expect((await replayRecording(lines.join("\n"))).error?.message).toMatch(/expected uuid/);
});

test("a game whose hero starts with other attributes is caught by them", async () => {
  const g = await (await Session.start({ pageSeed: 7, options: "time" })).skipText();
  await play(g);
  await quit(g);
  // the fifth seed, taken once the first level is made, decides the hero's attributes and starting kit
  let n = 0;
  const tampered = g.recording!.replace(/^(\d+) seed 7$/gm, (line, seq) => (++n === 5 ? `${seq} seed 8` : line)).replace(/^(\d+ T \d+) \w{4}$/gm, "$1");
  expect(n).toBeGreaterThanOrEqual(5);

  const replayed = await replayRecording(tampered);
  const [, recorded, shown] = /^line \d+ \(= \d+ @\S+ \S+ (\{.*\})\): the core shows \d+ @\S+ \S+ (\{.*\})$/.exec(replayed.error?.message ?? "")!;
  const [was, is] = [JSON.parse(recorded), JSON.parse(shown)];
  expect(["ST", "DX", "CO", "IN", "WI", "CH"].some((a) => was[a] !== is[a])).toBe(true);
});

test("prompts the player cancelled replay as cancelled", async () => {
  const g = await (await Session.start({ pageSeed: 7, options: "time" })).skipText();
  await g.send("i");
  await g.dismiss();
  await g.send("#");
  await g.answer({ kind: "ext_cmd", index: g.prompt!.kind === "ext_cmd" ? g.prompt.commands.find((c) => c.name === "name")!.index : -1 });
  if (g.prompt?.kind === "menu") await g.dismiss();
  await g.send("s");
  await quit(g);
  expect(g.recording).toMatch(/^\d+ m -$/m);

  const replayed = await replayRecording(g.recording!);
  expect(replayed.error).toBeNull();
  expect(replayed.state.status).toEqual(g.state.status);
});

test("a game that differs only in what the status line doesn't show is caught by its random generator", async () => {
  const g = await (await Session.start({ pageSeed: 7, options: "time" })).skipText();
  await play(g);
  await g.send("s".repeat(25));
  await quit(g);
  const check = /^(\d+ = \d+ @\d+,\d+) -?\d+ /m;
  expect(g.recording).toMatch(check);
  const replayed = await replayRecording(g.recording!.replace(check, "$1 1 "));
  expect(replayed.error?.message).toMatch(/^line \d+ \(= /);
});

test("a replay on another build goes by its checks, not the bytes of its files", async () => {
  const g = await (await Session.start({ pageSeed: 7, options: "time", shadowed: true })).skipText();
  await g.send("s".repeat(25));
  await quit(g);
  expect(g.recording).toMatch(/^\d+ lv [0-9a-f]{16}$/m);
  expect((await replayRecording(g.recording!.replace(/^(\d+ lv) \S+$/gm, `$1 ${"0".repeat(16)}`))).error).toBeNull();
});

test.each(CORES)("a replay on the %s core leaves the game's files byte for byte as the game did", async (ruleset) => {
  const g = await (await Session.start({ ruleset, pageSeed: 7, seedsVary: true, options: "time" })).skipText();
  await play(g);
  await g.send("s".repeat(10));
  const text = [...g.persisted].filter(([k]) => k.startsWith("replay/")).map(([, v]) => new TextDecoder().decode(v)).join("");

  const { files, error } = await replayCore(text, ruleset);
  expect(error).toBeNull();
  const game = [...g.persisted.keys()].filter((k) => k.startsWith("0Tester"));
  expect(game.length).toBeGreaterThan(1);
  const differing = game.filter((k) => Buffer.compare(Buffer.from(g.persisted.get(k)!), Buffer.from(files.get(k) ?? new Uint8Array())) !== 0);
  expect(differing).toEqual([]);
});

test.each(CORES)("hovering over the map during a game on the %s core leaves the replay byte for byte the same", async (ruleset) => {
  const g = await (await Session.start({ ruleset, pageSeed: 7, seedsVary: true, options: "time" })).skipText();
  await play(g);
  for (let x = 1; x < 79; x += 3) for (let y = 1; y < 20; y += 3) g.describe(x, y);
  await g.send("s".repeat(25));
  for (let x = 2; x < 79; x += 5) g.describe(x, 5);
  await g.send("s".repeat(25));
  const text = [...g.persisted].filter(([k]) => k.startsWith("replay/")).map(([, v]) => new TextDecoder().decode(v)).join("");

  const { files, error } = await replayCore(text, ruleset);
  expect(error).toBeNull();
  const game = [...g.persisted.keys()].filter((k) => k.startsWith("0Tester"));
  expect(game.filter((k) => Buffer.compare(Buffer.from(g.persisted.get(k)!), Buffer.from(files.get(k) ?? new Uint8Array())) !== 0)).toEqual([]);
});

test("items picked from a menu by address replay by name or else letter, and one that's gone stops the replay there", async () => {
  const g = await (await Session.start({ pageSeed: 7, options: "time" })).skipText();
  await g.send("D");
  await g.pick(/all types|^A /i);
  while (g.prompt?.kind === "menu" && !g.prompt.items.some((i) => /food ration/.test(i.text))) await g.pick(/all types|food/i);
  const picked = g.prompt?.kind === "menu" ? g.prompt.items.find((i) => /food ration/.test(i.text))! : null;
  expect(picked!.identifier).toBeGreaterThan(1000);
  await g.pick(/food ration/);
  while (g.prompt && g.prompt.kind !== "poskey") await g.dismiss();
  await g.send("s");
  await quit(g);
  const line = g.recording!.split("\n").find((l) => / m .*food ration/.test(l))!;
  expect(line).not.toContain(String(picked!.identifier));

  expect((await replayRecording(g.recording!)).error).toBeNull();
  const reworded = line.replace(/food ration/g, "food rations");
  expect((await replayRecording(g.recording!.replace(line, reworded))).error).toBeNull();
  const gone = await replayRecording(g.recording!.replace(line, reworded.replace(/,"\S"\]\]$/, ',"?"]]')));
  expect(gone.error?.message).toMatch(/^line \d+ \(m .*no item/);
});

test("a recording from in the older form still replays, and one with a recovery is refused", async () => {
  const g = await (await Session.start({ pageSeed: 7, options: "time" })).skipText();
  await g.send("sss");
  await g.send("D");
  await g.pick(/all types|^A /i);
  await g.answer({ kind: "menu", selection: [] });
  await quit(g);
  const lines = g.recording!.split("\n").filter(Boolean);
  const old = lines.flatMap((l, i) => {
    const pick = l.replace(/^(\d+ m \[\[.*),"\S*"\]\]$/, "$1]]");
    return / T \d+ \w{4}$/.test(l) ? [`${i + 1} ckpt 99`, `${i + 1} ${l.split(" ").slice(1, 3).join(" ")} 2026-01-01T00:00:00.000Z`] : [pick];
  });
  expect((await replayRecording(`${old.join("\n")}\n`)).error).toBeNull();
  const recovered = await replayRecording(`${lines.join("\n")}\n1 session recover 3 10 2026-01-01T00:00:00.000Z\n`);
  expect(recovered.error?.message).toMatch(/unknown session/);
});

test("a change of wording, a new field or gold's glyph number doesn't count as the game going differently", () => {
  const was = '1 @2,3 44 {"GOLD":"\\\\G0EEC0F2E:5","HP":"16","TITLE":"Tester the Stripling"}';
  expect(sameCheck(was, '1 @2,3 44 {"GOLD":"\\\\G0EEC0F2F:5","HP":"16","TITLE":"Tester the Fledgling","NEW":"1"}')).toBe(true);
  expect(sameCheck(was, '1 @2,3 44 {"GOLD":"\\\\G0EEC0F2E:6","HP":"16"}')).toBe(false);
  expect(sameCheck(was, '1 @2,3 44 {"GOLD":"\\\\G0EEC0F2E:5","HP":"15"}')).toBe(false);
  expect(sameCheck(was, '1 @2,4 44 {"GOLD":"\\\\G0EEC0F2E:5","HP":"16"}')).toBe(false);
});

test("the core reading the clock more or less often than it did doesn't stop a replay", async () => {
  const g = await (await Session.start({ pageSeed: 7, options: "time" })).skipText();
  await g.send("sss");
  await quit(g);
  const lines = g.recording!.split("\n");
  // each later line after the first is a read the core will find gone
  const fewer = lines.filter((l, i) => !/ now /.test(l) || i < lines.findIndex((x) => / T /.test(x)));
  expect((await replayRecording(fewer.join("\n"))).error).toBeNull();
  const more = lines.flatMap((l) => (/ now /.test(l) ? [l, l] : [l]));
  expect((await replayRecording(more.join("\n"))).error).toBeNull();
});
