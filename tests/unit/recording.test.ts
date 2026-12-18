import { expect, test, vi } from "vitest";
import { keepLastGame } from "../../src/offline/last-game";
import { answerLine, checkLine } from "../../src/worker/recorder";
import type { NetHackModule } from "../../src/worker/memory";
import { parseAnswer, parseRecording, Recording, ReplayHost } from "../../src/worker/replayer";

const head = '1 nhrec 1\n2 session new 2026-01-26T12:00:00.000Z tz=+11:00\n3 opt "name:A"\n4 rc ""\n';

test("a check line holds the core's status fields, not the panel's extras", () => {
  const m = { _nhweb_hero_x: () => 3, _nhweb_hero_y: () => 4, _nhweb_rng_fingerprint: () => 5 } as unknown as NetHackModule;
  const line = checkLine(7, m, { BL_HP: "12", hero_kind: "human priest", dungeon_name: "The Dungeons of Doom", dungeon_level: "1" });
  expect(line).toBe('= 7 @3,4 5 {"HP":"12"}');
});

test("text holding any character reads back as it was written", () => {
  const request = { kind: "getlin" as const, query: "" };
  for (const text of ['say "hi"\\', "line break ", "", " "]) {
    const line = answerLine(request, { kind: "getlin", text });
    const recording = parseRecording(`${head}5 ${line}\r\n`);
    expect(recording.sessions[0].recorded.get(0)?.tag).toBe("l");
    expect(parseAnswer(request, recording.sessions[0].recorded.get(0)!.rest)).toEqual({ kind: "getlin", text });
  }
  expect(parseRecording(head).utcOffset).toBe(11 * 3600);
});

const item = (identifier: number, text: string) =>
  ({ identifier, text, accelerator: "", groupAccelerator: "", attr: 0, color: 0, tile: -1, preselected: false });
const menu = (items: ReturnType<typeof item>[]) => ({ kind: "menu" as const, how: "any" as const, prompt: "", items, unlisted: "?" });

test("menu answers keep an empty choice apart from a cancelled menu", () => {
  const request = menu([]);
  expect(parseAnswer(request, answerLine(request, { kind: "menu", selection: [] }).slice(2))).toEqual({ kind: "menu", selection: [] });
  // the game takes no answer and no selection alike, as cancelling
  expect(parseAnswer(request, answerLine(request, { kind: "menu", selection: null }).slice(2))).toBeNull();
});

test("a menu answer finds its items by their text, whatever number the core gives them now", () => {
  const then = menu([item(0, "Weapons"), item(5000, "a sword"), item(5008, "an apple"), item(5016, "an apple")]);
  const rest = answerLine(then, { kind: "menu", selection: [{ identifier: 5016, count: 3 }, { identifier: 5000, count: -1 }, { identifier: 63, count: 1 }] }).slice(2);
  expect(rest).not.toMatch(/50\d\d/);

  const now = menu([item(0, "Weapons"), item(0, "an apple"), item(7000, "a new thing"), item(7008, "an apple"), item(7016, "a sword"), item(7024, "an apple")]);
  expect(parseAnswer(now, rest)).toEqual({ kind: "menu", selection: [{ identifier: 7024, count: 3 }, { identifier: 7016, count: -1 }, { identifier: 63, count: 1 }] });
  expect(() => parseAnswer(menu([item(1, "an apple")]), rest)).toThrow(/no item/);
});

const command = (c: { index: number; name: string }) => ({ ...c, description: "", autocompletes: false });

test("an extended command is named, so a command added before it doesn't change what's replayed", () => {
  const then = { kind: "ext_cmd" as const, commands: [{ index: 0, name: "pray" }, { index: 1, name: "quit" }].map(command) };
  const rest = answerLine(then, { kind: "ext_cmd", index: 1 }).slice(2);
  expect(rest).toBe('"quit"');
  const now = { kind: "ext_cmd" as const, commands: [{ index: 0, name: "new" }, { index: 1, name: "pray" }, { index: 2, name: "quit" }].map(command) };
  expect(parseAnswer(now, rest)).toEqual({ kind: "ext_cmd", index: 2 });
  expect(() => parseAnswer({ ...now, commands: [] }, rest)).toThrow(/no command/);
  expect(parseAnswer(now, answerLine(then, { kind: "ext_cmd", index: -1 }).slice(2))).toBeNull();
});

test("a character is named, so a role added before it doesn't change what's replayed", () => {
  const named = (name: string) => ({ name, femaleName: name, tile: 0, femaleTile: 0 });
  const choices = (roles: string[], races: string[]) => ({
    roles: roles.map(named),
    races: races.map(named),
    validRace: [],
    validGender: [],
    validAlign: [],
    chosen: { role: -1, race: -1, gender: -1, align: -1 },
  });
  const then = { kind: "player" as const, choices: choices(["Archeologist", "Valkyrie"], ["human", "dwarf"]) };
  const rest = answerLine(then, { kind: "player", role: 1, race: 1, gender: 1, align: 0 }).slice(2);
  expect(JSON.parse(rest)).toEqual(["Valkyrie", "dwarf", "female", "lawful"]);
  const now = { kind: "player" as const, choices: choices(["New", "Archeologist", "Valkyrie"], ["human", "dwarf"]) };
  expect(parseAnswer(now, rest)).toEqual({ kind: "player", role: 2, race: 1, gender: 1, align: 0 });
  expect(() => parseAnswer({ ...now, choices: choices(["New"], ["human", "dwarf"]) }, rest)).toThrow(/no choice/);
  // ROLE_NONE and ROLE_RANDOM do different things in the core
  const left = answerLine(then, { kind: "player", role: -2, race: -1, gender: 0, align: 0 }).slice(2);
  expect(parseAnswer(now, left)).toEqual({ kind: "player", role: -2, race: -1, gender: 0, align: 0 });
});

test("a game that can't replay doesn't replace the last game that can", () => {
  const set = vi.fn();
  vi.stubGlobal("localStorage", { setItem: set });
  expect(keepLastGame("1 nhrec 1\n1 session unrecorded 2026-01-26T12:00:00.000Z tz=+11:00\n")).toBe(false);
  expect(set).not.toHaveBeenCalled();
  expect(keepLastGame("1 nhrec 1\n1 session new 2026-01-26T12:00:00.000Z tz=+11:00\n")).toBe(true);
  expect(set).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});

test("a clock read where the lines pushed so far run out waits for its line", async () => {
  const recording = new Recording();
  recording.push(`${head}5 now 5\n`);
  const host = new ReplayHost(recording.sessions[0]!, {} as NetHackModule, 0, { post() {}, pace: () => Promise.resolve() }, 0, undefined, null, recording);
  expect(host.now()).toBe(5);
  const held = host.now();
  expect(held).toBeInstanceOf(Promise);
  recording.push("6 now 6\n");
  expect(await held).toBe(6);
});

test("the clock answers with each recorded time in turn, then the last", () => {
  const { sessions } = parseRecording(`${head}5 now 5\n6 now 6\n`);
  const session = sessions[0];
  const host = new ReplayHost(session, {} as NetHackModule, 0, { post() {}, pace: () => Promise.resolve() });
  expect([host.now(), host.now(), host.now()]).toEqual([5, 6, 6]);
});
