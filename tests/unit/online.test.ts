import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { COMPAT_VERSION } from "../../src/online/compat";
import { appCheckRefused, loadGames, onlineAddress, type OnlineDeps, OnlineSession } from "../../src/online/session";
import { lastTurnIn, linesIn, replayable, turnBefore } from "../../src/port/recording";
import { DEFAULT_RULESET, OFFERED_RULESETS } from "../../src/port/offered-rulesets";
import { LEGACY_RULESET, RULESETS } from "../../src/port/rulesets";

vi.mock("../../src/port/rulesets", () => import("./test-rulesets"));
vi.mock("../../src/port/offered-rulesets", () => import("./test-rulesets"));

const UNOFFERED = RULESETS.find((r) => !OFFERED_RULESETS.includes(r))!;
const START = { name: "Agnes", ruleset: DEFAULT_RULESET, utcOffset: 3600, options: "name:Agnes", config: "rc", build: { version: "5.0.0", core: "abc" } };
type Resumed = Awaited<ReturnType<OnlineDeps["resumeGame"]>>;
const inFlight = (recording: string, game = "old", ruleset?: string): NonNullable<Resumed> => ({ game, utcOffset: 0, options: "o", config: "c", recording, now: 4000, ...(ruleset ? { ruleset } : {}) });

let starts: number;
let resumes: { game?: string; name: string }[];
let found: Resumed;
let started: Parameters<OnlineDeps["startGame"]>[0][];
let asks: { game: string; turn: number; inject?: boolean; sentAt: number }[];
let down: number;
let refuse: string | null;
let waits: boolean[];
let bonesAsks: { game: string; level: string }[];
let waitingBones: Record<string, string>;
let fileAsks: string[];
let storedBones: Record<string, string>;

function fail() {
  if (refuse) throw Object.assign(new Error("refused"), { code: refuse });
  if (down-- > 0) throw Object.assign(new Error("down"), { code: "functions/internal" });
}

const deps = (): OnlineDeps => ({
  listGames: async () => ({ games: [] }),
  now: () => 1000,
  waiting: (on) => waits.push(on),
  async startGame(input) {
    fail();
    starts++;
    started.push(input);
    return { game: `game-${starts}`, utcOffset: input.utcOffset, options: input.options, config: input.config, now: 4000 };
  },
  async resumeGame(input) {
    fail();
    resumes.push(input);
    return found;
  },
  async seed(input) {
    fail();
    asks.push(input);
    return { seed: input.turn * 1000, now: 5000 + asks.length, validTurns: 100, askAheadTurns: 5 };
  },
  async bones({ game, level }) {
    fail();
    bonesAsks.push({ game, level });
    const bones = waitingBones[level] ?? null;
    delete waitingBones[level];
    return { bones };
  },
  async bonesFile({ hash }) {
    fail();
    fileAsks.push(hash);
    return hash in storedBones ? { bones: storedBones[hash]! } : null;
  },
});

const opened = async (want = {}) => {
  const session = new OnlineSession(deps());
  await session.open(START, want);
  return session;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  starts = 0;
  resumes = [];
  found = null;
  started = [];
  asks = [];
  down = 0;
  refuse = null;
  waits = [];
  bonesAsks = [];
  waitingBones = {};
  fileAsks = [];
  storedBones = {};
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("with no game in flight, a new one starts from nothing, on the ruleset asked for", async () => {
  const game = await new OnlineSession(deps()).open(START, {});
  expect(game).toMatchObject({ game: "game-1", recording: "", ruleset: START.ruleset });
  expect(started[0]).toMatchObject({ ruleset: START.ruleset });
});

test("a game in flight comes back with its recording, on its own ruleset, offered or not, rather than another starting", async () => {
  found = inFlight("1 T 3 abcd\n", "old", UNOFFERED);
  expect(await new OnlineSession(deps()).open(START, {})).toEqual(found);
  expect(starts).toBe(0);
});

test("a game the server names no ruleset for is on the one games had before there were others", async () => {
  found = inFlight("1 T 3 abcd\n");
  expect(await new OnlineSession(deps()).open(START, {})).toMatchObject({ ruleset: LEGACY_RULESET });
});

test("a game on a ruleset this page can't play doesn't come back on another", async () => {
  found = inFlight("1 T 3 abcd\n", "old", "nethack-9.9.9");
  await expect(new OnlineSession(deps()).open(START, {})).rejects.toThrow(/nethack-9\.9\.9/);
});

test("the games to go back to are those this page can play, offered or not, each on its ruleset", async () => {
  const listed = { name: "A", startedAt: 1, lastPlayedAt: 2 };
  const games = await loadGames({
    now: () => 1,
    listGames: async () => ({
      games: [
        { ...listed, game: "old" },
        { ...listed, game: "named", ruleset: LEGACY_RULESET },
        { ...listed, game: "unoffered", ruleset: UNOFFERED },
        { ...listed, game: "newer", ruleset: "nethack-9.9.9" },
      ],
    }),
  });
  expect(games.map((g) => [g.game, g.ruleset])).toEqual([["old", LEGACY_RULESET], ["named", LEGACY_RULESET], ["unoffered", UNOFFERED]]);
});

test("the game asked for is the one asked about", async () => {
  await opened({ game: "wanted" });
  expect(resumes[0]).toMatchObject({ game: "wanted", name: "Agnes" });
});

test("coming back says which rulesets this page can play, so the server can refuse a game it can't", async () => {
  await opened();
  expect(resumes[0]).toMatchObject({ rulesets: [...RULESETS] });
});

test("starting and coming back say how new the page is, so the server can send an older page to update", async () => {
  await opened();
  expect(resumes[0]).toMatchObject({ compat: COMPAT_VERSION });
  expect(started[0]).toMatchObject({ compat: COMPAT_VERSION });
});

test("a new game always starts one, whatever's in flight", async () => {
  found = inFlight("1 T 3 abcd\n");
  await opened({ fresh: true });
  expect(resumes).toEqual([]);
  expect(starts).toBe(1);
});

test("one ask serves a turn: each further seed is one more, and the time stays that answer's", async () => {
  const session = await opened();
  session.recorded("1 T 7 abcd");
  expect(await session.seed()).toEqual({ seed: 7000, now: 5001, validTurns: 100, askAheadTurns: 5 });
  expect(await session.seed()).toEqual({ seed: 7001, now: 5001, validTurns: 100, askAheadTurns: 5 });
  expect(asks).toEqual([{ game: "game-1", turn: 7, sentAt: 1000 }]);
});

test("a turn with no seeds asks nothing; a new turn that wants one asks and counts from its own answer", async () => {
  const session = await opened();
  await session.seed();
  session.recorded("1 k 106\n1 T 1 abcd\n1 k 106\n1 T 2 abcd");
  expect(await session.seed()).toEqual({ seed: 2000, now: 5002, validTurns: 100, askAheadTurns: 5 });
  expect(asks.map((a) => a.turn)).toEqual([0, 2]);
});

test("the count wraps at 32 bits", async () => {
  const session = await opened();
  (session as unknown as { base: object }).base = { turn: 0, seed: 0xffffffff, now: 1, used: 0 };
  expect((await session.seed()).seed).toBe(0xffffffff);
  expect((await session.seed()).seed).toBe(0);
});

test("a game coming back asks for the turn in its recording", async () => {
  found = inFlight("1 T 41 abcd\n1 k 1\n1 T 42 abcd\n1 k 2\n");
  expect((await (await opened()).seed()).seed).toBe(42000);
});

test("a seed to inject asks for its own key and turn, and leaves that turn's count to the core's seeds", async () => {
  const session = await opened();
  session.recorded("1 T 24 abcd");
  expect(await session.seed(25)).toEqual({ seed: 25000, now: 5001, validTurns: 100, askAheadTurns: 5 });
  session.recorded("1 T 25 abcd");
  expect((await session.seed()).seed).toBe(25000);
  expect((await session.seed()).seed).toBe(25001);
  expect(asks.map(({ turn, inject }) => ({ turn, inject }))).toEqual([{ turn: 25, inject: true }, { turn: 25, inject: undefined }]);
});

test("no answer means waiting, however long, and saying so", async () => {
  const session = await opened();
  down = 2;
  let reply: { seed: number } | null = null;
  void session.seed().then((r) => (reply = r));
  await vi.advanceTimersByTimeAsync(1);
  expect(reply).toBeNull();
  expect(waits).toEqual([true]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(reply).toBeNull();
  await vi.advanceTimersByTimeAsync(5000);
  expect(reply).toEqual({ seed: 0, now: 5001, validTurns: 100, askAheadTurns: 5 });
  expect(waits).toEqual([true, false]);
});

test("an answer that won't change isn't asked for again", async () => {
  const session = await opened();
  refuse = "functions/not-found";
  await expect(session.seed()).rejects.toThrow("refused");
  expect(waits).toEqual([]);
});

test("starting a game waits for the server too", async () => {
  down = 2;
  const opening = new OnlineSession(deps()).open(START, {});
  await vi.advanceTimersByTimeAsync(10000);
  expect((await opening).game).toBe("game-1");
  expect(waits).toEqual([true, false]);
});

test("the last turn is read from whole lines only", () => {
  expect(lastTurnIn("1 k 84\n1 T 3 abcd\n1 y \"T 9\"")).toBe(3);
  expect(lastTurnIn("1 seed 5")).toBeNull();
  expect(lastTurnIn('1 T 3 abcd\n1 l "x\u20281 T 99999"')).toBe(3);
  expect(lastTurnIn("1 T 3 abcd")).toBe(3);
});

test("the turn before one is the latest the recording reaches short of it", () => {
  const text = "1 T 1 abcd\n1 k 84\n1 T 2 abcd\n1 T 5 abcd\n2 T 5 abcd\n2 T 6 abcd";
  expect(turnBefore(text, 6)).toBe(5);
  expect(turnBefore(text, 5)).toBe(2);
  expect(turnBefore(text, 4)).toBe(2);
  expect(turnBefore(text, 1)).toBeNull();
});

test("a game whose start wasn't recorded, or continued from a checkpoint, isn't offered to replay", () => {
  expect(replayable("1 nhrec 1\n1 session new 2026-11-03 tz=+00:00\n1 end over\n")).toBe(true);
  expect(replayable("1 nhrec 1\n1 session unrecorded 2026-11-03 tz=+00:00\n")).toBe(false);
  expect(replayable("1 nhrec 1\n1 session new 2026-11-03 tz=+00:00\n2 session recover 2026-11-03\n")).toBe(false);
});

test("lines are counted by their ends", () => {
  expect(linesIn("")).toBe(0);
  expect(linesIn("a\nb\n")).toBe(2);
});

test("the address says which mode, which game, and what a new one is played on", () => {
  expect(onlineAddress("A b", { game: "g1", ruleset: LEGACY_RULESET })).toBe(`/online/play/?name=A+b&ruleset=${LEGACY_RULESET}&game=g1`);
  expect(onlineAddress("A", { ruleset: LEGACY_RULESET })).toBe(`/online/play/?name=A&ruleset=${LEGACY_RULESET}&new=`);
});

test.each([
  ["appCheck/initial-throttle", 403, true],
  ["appCheck/throttled", 403, true],
  ["appCheck/throttled", 404, true],
  ["appCheck/throttled", 429, false],
  ["appCheck/initial-throttle", 408, false],
  ["appCheck/initial-throttle", 503, false],
  ["appCheck/fetch-network-error", undefined, false],
  ["appCheck/recaptcha-error", undefined, false],
  ["functions/unauthenticated", 403, false],
])("App Check's %s with status %s counts as refused: %s", (code, httpStatus, refused) => {
  expect(appCheckRefused({ code, customData: { httpStatus } })).toBe(refused);
});

test("bones for a level are asked for by the game and the level's name, and come as bytes, or as none", async () => {
  const session = await opened();
  waitingBones["bonD0.4"] = btoa("\x00\x01\xff");
  expect(await session.bones("bonD0.4")).toEqual(Uint8Array.from([0, 1, 255]));
  expect(await session.bones("bonD0.4")).toBeNull();
  expect(bonesAsks).toEqual([
    { game: "game-1", level: "bonD0.4" },
    { game: "game-1", level: "bonD0.4" },
  ]);
});

test("asking for bones waits for the server like a seed, however long, and says so", async () => {
  const session = await opened();
  waitingBones["bonD0.4"] = btoa("b");
  down = 2;
  const asked = session.bones("bonD0.4");
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await asked).toEqual(Uint8Array.from([98]));
  expect(waits).toEqual([true, false]);
});

test("a game coming back fetches each set of bones its recording loaded once, leaving out any the server hasn't got", async () => {
  const [a, b, c] = ["a", "b", "c"].map((x) => x.repeat(64));
  storedBones = { [a!]: btoa("A"), [b!]: btoa("B") };
  const session = await opened();
  const recording = `1 bones bonD0.1 ${a}\n2 bones bonD0.2 -\n3 bones bonD0.3 ${b}\n4 bones bonD0.5 ${c}\n5 bones bonD0.6 ${a}\n`;
  expect(await session.bonesFor(recording)).toEqual({ [a!]: Uint8Array.from([65]), [b!]: Uint8Array.from([66]) });
  expect(fileAsks).toEqual([a, b, c]);
  expect(await session.bonesFor("1 T 1 abcd\n")).toEqual({});
});
