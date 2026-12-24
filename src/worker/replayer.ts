// Plays a recorded game again: each session runs the core afresh, answered
// from the recording instead of the player. See docs/recording.md.
import type { Answer, GameEvent, GameRequest, MenuItem, MenuSelection } from "../protocol";
import { CONFIG_FILE, type CoreEvent, type Game, type GameHost, type GameSnapshot, type Input } from "./game";
import { LEGACY_RULESET, type Ruleset } from "../port/rulesets";
import type { NetHackModule } from "./memory";
import { ALIGNS, ANSWER_TAGS, checkLine, FORMAT, GENDERS, levelsHash, turnSum, zoneSeconds } from "./recorder";

export class ReplayError extends Error {}

// what the status line shows of the game itself, in figures a change of wording leaves alone
const GAME_FIELDS = ["AC", "CH", "CO", "DX", "ENE", "ENEMAX", "GOLD", "HD", "HP", "HPMAX", "IN", "STR", "TIME", "WI", "XP"];

/** Gold is shown with its glyph's number, which moves as glyphs are added. */
const gameValue = (field: string, text: string) => (field === "GOLD" ? text.replace(/^.*:/, "") : text);

/** Whether a `=` line's rest, written by this build or another, says the same of the game. */
export function sameCheck(a: string, b: string): boolean {
  const parts = (rest: string) => /^(\S+ \S+ \S+) (\{.*\})$/.exec(rest);
  const [x, y] = [parts(a), parts(b)];
  if (!x || !y || x[1] !== y[1]) return false;
  const [xs, ys] = [JSON.parse(x[2]) as Record<string, string>, JSON.parse(y[2]) as Record<string, string>];
  return GAME_FIELDS.every((f) => xs[f] === undefined || ys[f] === undefined || gameValue(f, xs[f]) === gameValue(f, ys[f]));
}

/** A promise that never settles; a fresh one each time, as one shared would keep every core waiting on it alive. */
export const never = <T>() => new Promise<T>(() => {});
const ESC = 27;
const MARKS = new Set(["ckpt", "T", "=", "lv", "asc", "back", "now", "reseed"]);
// as long as Game pauses for the core's delay_output
const DELAY_MS = 50;
// `<variant>-<version>`, and a revision of our fork's after it
const RULESET_ID = /^[a-z][a-z0-9]*-\d+(?:\.\d+)*(?:-\d+)?$/;

export interface Line {
  /** Its place in the recording, counting from 1. */
  at: number;
  tag: string;
  rest: string;
}

/** Where each line a recording's sessions replay starts in its text, and its line number, for all its sessions. */
interface LineIndex {
  text: string;
  starts: Uint32Array;
  ats: Uint32Array;
  count: number;
}

/**
 * A session's lines, kept as where each starts in the recording's text and
 * read again as the replay reaches it: as parsed objects, a long game's lines
 * take several times the text's own size.
 */
export class SessionLines {
  private count = 0;

  constructor(
    private readonly index: LineIndex,
    private readonly from: number,
  ) {}

  get length(): number {
    return this.count;
  }

  get(i: number): Line | undefined {
    if (i >= this.count) return undefined;
    const { text, starts, ats } = this.index;
    const start = starts[this.from + i];
    const end = text.indexOf("\n", start);
    return parseLine(text.slice(start, end < 0 ? undefined : end), ats[this.from + i]);
  }

  first(tag: string): Line | undefined {
    for (let i = 0; i < this.length; i++) {
      const line = this.get(i);
      if (line?.tag === tag) return line;
    }
    return undefined;
  }

  /** The next line of the recording, already read; sessions take theirs in order. */
  take(start: number, at: number): void {
    const index = this.index;
    // room for a recording still being written to go on
    if (index.count === index.starts.length) {
      const [starts, ats] = [new Uint32Array(index.count * 2 + 1), new Uint32Array(index.count * 2 + 1)];
      starts.set(index.starts);
      ats.set(index.ats);
      Object.assign(index, { starts, ats });
    }
    index.starts[index.count] = start;
    index.ats[index.count] = at;
    index.count++;
    this.count++;
  }
}

export interface RecordedSession {
  kind: "new" | "restore" | "unrecorded";
  options: string;
  config: string;
  recorded: SessionLines;
}

/** A line's parts; throws if it can't be read. */
export function parseLine(raw: string, at: number): Line {
  // [\s\S], as JSON leaves U+2028 and U+2029 in strings, which . doesn't match
  const m = /^(\d+) (\S+)(?: ([\s\S]*))?$/.exec(raw.replace(/\r$/, ""));
  if (!m) throw new ReplayError(`unreadable line: ${raw}`);
  return { at, tag: m[2], rest: m[3] ?? "" };
}

/**
 * A recording's sessions, as its lines are pushed to it. A session counts once its first played line is in, so its
 * options are in before it boots.
 */
export class Recording {
  readonly sessions: RecordedSession[] = [];
  private zone: number | null = null;
  /** A session whose opening lines are in, but none it plays yet. */
  private opening: RecordedSession | null = null;
  /** Lines pushed so far, empty ones too, so the next gets the next number. */
  private lines = 0;
  private pushed: (() => void)[] = [];

  private readonly index: LineIndex = { text: "", starts: new Uint32Array(0), ats: new Uint32Array(0), count: 0 };
  /** The `ruleset` line, if the recording has one. */
  rulesetLine: Line | null = null;

  /** The ruleset the game was played on: one this build may not have, if the recording names it. */
  get ruleset(): string {
    return this.rulesetLine?.rest ?? LEGACY_RULESET;
  }

  /** Seconds east of UTC, fixed when the game started. */
  get utcOffset(): number {
    return this.zone ?? 0;
  }

  /** Resolves when lines are next pushed. */
  next(): Promise<void> {
    return new Promise((resolve) => this.pushed.push(resolve));
  }

  /** Whole lines that go on from the last, each ending in a newline; throws at one that can't be read. */
  push(text: string): void {
    const from = this.index.text.length;
    this.index.text += text;
    const all = this.index.text;
    for (let start = from; start < all.length; ) {
      const newline = all.indexOf("\n", start);
      const end = newline < 0 ? all.length : newline;
      const lineStart = start;
      start = end + 1;
      const at = ++this.lines;
      if (end > lineStart) this.read(parseLine(all.slice(lineStart, end), at), (session) => session.recorded.take(lineStart, at));
    }
    // a request held at the end of the lines goes on
    const pushed = this.pushed;
    this.pushed = [];
    for (const go of pushed) go();
  }

  /** A finished recording's last session, which may have no played lines. */
  finish(): void {
    if (this.opening) this.sessions.push(this.opening);
    this.opening = null;
  }

  /** Takes in a line, giving `keep` the session it's played in, if it's one a session plays. */
  private read(line: Line, keep: (session: RecordedSession) => void): void {
    const session = this.opening ?? this.sessions[this.sessions.length - 1];
    if (line.tag === "nhrec") {
      if (Number(line.rest) !== FORMAT) throw new ReplayError(`recording format ${line.rest}, not ${FORMAT}`);
    } else if (line.tag === "ruleset") {
      if (session) throw new ReplayError(`line ${line.at} names the ruleset after the game started`);
      if (this.rulesetLine) throw new ReplayError(`line ${line.at} names the ruleset again`);
      if (!RULESET_ID.test(line.rest)) throw new ReplayError(`line ${line.at} names no ruleset: ${line.rest}`);
      this.rulesetLine = line;
    } else if (line.tag === "session") {
      const [kind] = line.rest.split(" ");
      if (kind !== "new" && kind !== "restore" && kind !== "unrecorded") throw new ReplayError(`unknown session: ${line.rest}`);
      const tz = /tz=(\S+)/.exec(line.rest)?.[1];
      if (tz && this.zone === null) this.zone = zoneSeconds(tz);
      if (this.opening) this.sessions.push(this.opening);
      this.opening = { kind, options: "", config: "", recorded: new SessionLines(this.index, this.index.count) };
    } else if (!session) {
      throw new ReplayError(`line ${line.at} comes before any session`);
    } else if (line.tag === "opt") {
      session.options = JSON.parse(line.rest);
    } else if (line.tag === "rc") {
      session.config = JSON.parse(line.rest);
    } else if (line.tag !== "alone") {
      if (this.opening) this.sessions.push(this.opening);
      this.opening = null;
      keep(session);
    }
  }
}

/** A finished recording: every line read, so one that can't be read fails here, before any replay. */
export function parseRecording(text: string): Recording {
  const recording = new Recording();
  recording.push(text.endsWith("\n") || !text ? text : `${text}\n`);
  recording.finish();
  if (!recording.sessions.length) throw new ReplayError("no game in the recording");
  return recording;
}

const JSON_TEXT = /^("(?:[^"\\]|\\.)*")(?: (-?\d+))?$/;

/** The answer a line records, in the numbers `request` goes by; throws if what it names isn't there. */
export function parseAnswer(request: GameRequest, rest: string): Answer | null {
  if (rest === "-") return null;
  switch (request.kind) {
    case "yn": {
      const m = JSON_TEXT.exec(rest);
      if (!m) break;
      return m[2] === undefined ? { kind: "yn", key: JSON.parse(m[1]) } : { kind: "yn", key: JSON.parse(m[1]), count: Number(m[2]) };
    }
    case "getlin":
      return { kind: "getlin", text: JSON.parse(rest) };
    case "menu":
      return { kind: "menu", selection: (JSON.parse(rest) as MenuPick[]).map((pick) => menuSelection(request.items, pick)) };
    case "text":
      return { kind: "text" };
    case "ext_cmd": {
      const name: string = JSON.parse(rest);
      const command = request.commands.find((c) => c.name === name);
      if (!command) throw new ReplayError(`there's no command ${name}`);
      return { kind: "ext_cmd", index: command.index };
    }
    case "player": {
      const [role, race, gender, align] = JSON.parse(rest) as (string | number)[];
      const { roles, races } = request.choices;
      return {
        kind: "player",
        role: pickNumber(roles.map((r) => r.name), role),
        race: pickNumber(races.map((r) => r.name), race),
        gender: pickNumber(GENDERS, gender),
        align: pickNumber(ALIGNS, align),
      };
    }
  }
  throw new ReplayError(`unreadable ${request.kind} answer: ${rest}`);
}

type MenuPick = [string, number, number, string?] | [number, number];

function menuSelection(items: MenuItem[], pick: MenuPick): MenuSelection {
  if (typeof pick[0] === "number") return { identifier: pick[0], count: pick[1] as number };
  const [text, which, count, letter] = pick as [string, number, number, string?];
  const selectable = items.filter((i) => i.identifier !== 0);
  const lettered = letter ? selectable.filter((i) => i.accelerator === letter) : [];
  const item = selectable.filter((i) => i.text === text)[which] ?? (lettered.length === 1 ? lettered[0] : undefined);
  if (!item) throw new ReplayError(`the menu has no item ${JSON.stringify(text)}`);
  return { identifier: item.identifier, count };
}

// a number is a pick left to the core, as ROLE_NONE and ROLE_RANDOM are
function pickNumber(names: string[], name: string | number): number {
  if (typeof name === "number") return name;
  const at = names.indexOf(name);
  if (at < 0) throw new ReplayError(`there's no choice ${name}`);
  return at;
}

/**
 * A key or click; throws at a click whose button isn't 1 or 2, as the core looks it up in Cmd.mousebtn and outside that
 * reads an arbitrary pointer, which can crash natively where wasm reads on. A key of 0 is a click with button 0, whose
 * slot holds Cmd.cmdbinds: never null, and no command, so at a command the game rings the bell.
 */
export function parseInput(line: Line): Input {
  const n = line.rest.split(" ").map(Number);
  if (line.tag === "k") return { key: n[0] };
  // `| 0` is the whole number the core is given
  const button = n[2] | 0;
  if (button !== 1 && button !== 2) throw new ReplayError(`there's no mouse button ${button}`);
  return { click: { x: n[0], y: n[1], button: n[2] } };
}

/** A recorded time; throws at one the core can't take. */
function clockTime(seconds: number): number {
  if (!Number.isInteger(seconds)) throw new ReplayError("a time is a whole number of seconds");
  if (seconds < 0 || seconds >= 2 ** 31) throw new ReplayError("the core cuts times to 32 bits in places, so it would play one before 1970 or after 03:14:07 UTC on 19 January 2038 as another");
  return seconds;
}

/** A core event as a replay met it: in which session, counting from 0, and at which line of the recording, the last one read before it. */
export type ReplayedEvent = CoreEvent & { session: number; line: number };

export interface ReplayHooks {
  /** The events the game shows, as it would to a player. */
  post(events: GameEvent[]): void;
  /**
   * Waited for before each answer, to set the pace; resolves at once to go as
   * fast as the core can. `turn` if a turn has begun since the last answer,
   * `request` if this answer is to a prompt rather than a key for a command,
   * and `line`, the recording line the answer is on, counting from 1.
   */
  pace(at: {
    turn?: number;
    request?: GameRequest;
    line?: number;
    /** While the core waits for a key: a snapshot of it there, or null where it can't take one, as at a --More--. */
    snapshot?: () => Promise<CoreSnapshot | null>;
  }): Promise<void>;
  /** The snapshot `replay` was given is loaded: the game is where it was taken, and goes on from there. */
  loaded?(): void;
  /** The core's pause in an animation, such as a zap; it plays at its own pace without this. */
  delay?(): Promise<void>;
  /** The bones with this hash, which a recording names rather than holds. */
  bones?(hash: string): Uint8Array | undefined;
  /** This core is the build that made the recording, so its files can be compared. */
  sameBuild?: boolean;
  /** The replay is held at the end of the lines pushed so far. */
  waiting?(): void;
  /** Each event the core reports, in the order it reports them. */
  event?(event: ReplayedEvent): void;
  /**
   * The game ends at its first wait with the game over, as at the questions after a death: the rest is answered as
   * cancelled, and nothing more of the recording is read. Nothing the player answers there changes the result.
   */
  endAtGameOver?: boolean;
}

/** The core's memory, its stack pointer and Asyncify's saved frames of the call it waits on, as the shim gives them. */
export interface CoreMemory {
  memory: Uint8Array;
  stack: number;
  data: number;
}

/** The call the core waits on, as the shim records it; see local_callback in winshim.c. */
interface WaitingCall {
  /** The core waiting: every core in this thread records its calls here. */
  core: NetHackModule;
  name: string;
  args: unknown[];
  finish(result: unknown): void;
  save(): CoreMemory;
  load(memory: CoreMemory): void;
}

const waitingCall = () => (globalThis as { nethackGlobal?: { paused?: WaitingCall } }).nethackGlobal?.paused;

/** An open file: Emscripten keeps its position, not the core's memory. */
interface OpenFile {
  fd: number;
  path: string;
  position: number;
}

interface Streams {
  streams: (OpenFile | null | undefined)[];
  close(stream: OpenFile): void;
}

// 0 to 2 are the console's
const openFiles = (m: NetHackModule) => ((m.FS as unknown as Streams).streams ?? []).filter((s): s is OpenFile => !!s && s.fd > 2);

/**
 * A replay's core as it waited for a command key, which a fresh core of the same build, started for the same session
 * and waiting at its first command key, can take up and go on from.
 */
export interface CoreSnapshot {
  /** The session, counting from 0. */
  session: number;
  /** The files the session started with, to start its core again. */
  start: Map<string, Uint8Array>;
  /** The call the core waited on, and its arguments. */
  name: string;
  args: unknown[];
  core: CoreMemory;
  files: Map<string, Uint8Array>;
  open: OpenFile[];
  game: GameSnapshot;
  host: HostSnapshot;
}

/** ReplayHost's place in the recording, as a core snapshot keeps it. */
export interface HostSnapshot {
  at: number;
  clock: number | null;
  status: Record<string, string>;
  closed: boolean;
}

/** How a session's replay stopped: at its recorded end, or where its recording ran out. */
export type SessionEnd = "end" | "out";

/**
 * Answers the core from one session's recording, checking as it goes that
 * the core is where the recording says it was.
 */
export class ReplayHost implements GameHost {
  readonly alone = false;
  game: Game | null = null;
  private at = 0;
  /** What the status line shows, as far as the replay has gone. */
  status: Record<string, string> = {};
  private finish!: (end: SessionEnd) => void;
  readonly finished = new Promise<SessionEnd>((resolve) => (this.finish = resolve));
  private failed: ((e: ReplayError) => void) | null = null;
  readonly failure = new Promise<never>((_, reject) => (this.failed = reject));
  /** Past the session's end, or stopped: the core is never answered again. */
  private done = false;
  /** Went differently from the recording, or the core stopped before its end. */
  diverged = false;
  private clock: number | null = null;
  /** At or past the first wait with the game over, under `endAtGameOver`. */
  private closed = false;

  constructor(
    private readonly session: RecordedSession,
    private readonly m: NetHackModule,
    private readonly offset: number,
    private readonly hooks: ReplayHooks,
    private readonly index = 0,
    private readonly start = new Map<string, Uint8Array>(),
    /** A snapshot to take up at the session's first command key, rather than play on from the start. */
    private loading: CoreSnapshot | null = null,
    /** The recording the session is in, if more lines may be pushed to it. */
    private readonly recording?: Recording,
  ) {
    void this.failure.catch(() => {});
  }

  /** Where the replay is in the recording, for a core snapshot. */
  snapshot(): HostSnapshot {
    return { at: this.at, clock: this.clock, status: { ...this.status }, closed: this.closed };
  }

  restore(snapshot: HostSnapshot): void {
    this.at = snapshot.at;
    this.clock = snapshot.clock;
    this.status = { ...snapshot.status };
    this.closed = snapshot.closed;
  }

  post(events: GameEvent[]): void {
    if (this.done) return;
    for (const e of events)
      if (e.type === "status") for (const [k, v] of Object.entries(e.fields)) this.status[k] = v.text;
    this.guard(() => this.hooks.post(events));
  }

  // what goes wrong in here is the replay's to report: Game would answer the core ESC and carry on
  async request(request: GameRequest): Promise<Answer | null> {
    if (this.closing()) return this.done ? never() : null;
    const line = await this.next([ANSWER_TAGS[request.kind]], request);
    // a null inside the array is a cancelled prompt; guard's own null means it couldn't be read
    const parsed = this.guard(() => [parseAnswer(request, line.rest)], line);
    return parsed ? parsed[0] : never();
  }

  async nextInput(): Promise<Input> {
    if (this.closing()) return this.done ? never() : { key: ESC };
    const line = await this.next(["k", "c"]);
    return this.guard(() => parseInput(line), line) ?? never();
  }

  async persist(exiting = false): Promise<void> {
    if (!exiting || this.done) return;
    if (this.closing()) return this.stopWith("end");
    const line = this.take("end");
    if (!line) return;
    const how = this.m._nhweb_game_over() ? "over" : "save";
    if (line.rest !== how) return this.fail(line, `the game ended by ${how}`);
    const after = this.session.recorded.get(this.at);
    if (after) return this.fail(after, "comes after the session's end");
    this.stopWith("end");
  }

  /** The core stopped on its own: fine after the session's end, a failure before it. */
  stopped(why: string): void {
    if (this.done) return;
    this.diverged = true;
    this.failed?.(new ReplayError(why));
    this.stopWith("out");
  }

  /** Ends the session, leaving its core waiting for good. */
  stop(): void {
    this.stopWith("out");
  }

  /** The next recorded time; as the core's reads of the clock aren't the game, one with none left to take gets the last. */
  now(): number {
    if (this.closed) return this.clock ?? this.firstClock();
    let ahead = this.at;
    let line = this.session.recorded.get(ahead);
    while (line && line.tag !== "now" && MARKS.has(line.tag)) line = this.session.recorded.get(++ahead);
    if (line?.tag === "now") {
      const line = this.take("now");
      const time = line && this.guard(() => clockTime(Number(line.rest)), line);
      if (time !== null) this.clock = time;
    }
    return this.clock ?? this.firstClock();
  }

  /** The session's first recorded time, for a read of the clock before any is taken. */
  private firstClock(): number {
    const first = this.session.recorded.first("now");
    return (first && this.guard(() => clockTime(Number(first.rest)), first)) ?? 0;
  }

  randomSeed(): number {
    if (this.closed) return 0;
    return Number(this.take("seed")?.rest ?? 0);
  }

  uuid(): string {
    if (this.closed) return "";
    return this.take("uuid")?.rest ?? "";
  }

  utcOffset(): number {
    return this.offset;
  }

  async bonesWanted(name: string): Promise<Uint8Array | null> {
    if (this.closed) return null;
    const line = this.take("bones");
    if (!line) return never();
    const [recorded, hash] = line.rest.split(" ");
    if (recorded !== name) {
      this.fail(line, `the core wants bones for ${name}`);
      return never();
    }
    if (hash === "-") return null;
    const data = this.hooks.bones?.(hash);
    if (!data) {
      this.fail(line, "these bones aren't kept here");
      return never();
    }
    return data;
  }

  bonesLeft(): void {}

  gameEvent(event: CoreEvent): void {
    if (this.done) return;
    const line = this.session.recorded.get(Math.max(0, this.at - 1))?.at ?? 0;
    this.guard(() => this.hooks.event?.({ ...event, session: this.index, line }));
  }

  delayOutput(): Promise<void> {
    return this.hooks.delay?.() ?? new Promise((resolve) => setTimeout(resolve, DELAY_MS));
  }

  /** Whether the game has ended under `endAtGameOver`, so the recording is read no further. */
  private closing(): boolean {
    if (!this.closed && this.hooks.endAtGameOver && !this.done && this.m._nhweb_game_over()) this.closed = true;
    return this.closed;
  }

  /**
   * The next answer for the core, once the pace allows; never, past the
   * session's end. The marks before it are checked first, so a pause at a
   * new turn comes before that turn's first command.
   */
  private async next(tags: string[], request?: GameRequest): Promise<Line> {
    let turn: number | undefined;
    for (;;) {
      for (let line = this.session.recorded.get(this.at); line && MARKS.has(line.tag); line = this.session.recorded.get(this.at)) {
        this.at++;
        if (line.tag === "T") turn = Number(line.rest.split(" ")[0]);
        if (this.guard(() => this.mark(line), line) === null) break;
      }
      if (this.done) return never();
      if (this.session.recorded.get(this.at) || this.complete) break;
      // held at the end of the lines pushed so far, showing the turn they reach
      if (turn !== undefined && !this.loading) {
        await this.paced(turn, request);
        turn = undefined;
        if (this.done) return never();
      }
      if (!this.session.recorded.get(this.at)) {
        this.hooks.waiting?.();
        await this.recording!.next();
      }
    }
    if (this.loading) {
      if (!request && (await this.load(this.loading))) return never();
    } else await this.paced(turn, request);
    return this.take(...tags) ?? never();
  }

  private async paced(turn: number | undefined, request?: GameRequest): Promise<void> {
    try {
      const snapshot = request ? undefined : () => this.takeSnapshot();
      await this.hooks.pace({ turn, request, line: this.session.recorded.get(this.at)?.at, snapshot });
    } catch (e) {
      this.stopped(e instanceof Error ? e.message : String(e));
    }
  }

  /** The session's lines are all there: no more can come once another session follows it. */
  private get complete(): boolean {
    return !this.recording || !!this.recording.sessions[this.index + 1];
  }

  /** A snapshot of the core waiting for a command key; null at any other wait. */
  private async takeSnapshot(): Promise<CoreSnapshot | null> {
    // the core is still on its way into the wait when the pace is asked for
    await new Promise((resolve) => setTimeout(resolve, 0));
    const call = waitingCall();
    if (this.done || !this.game || call?.core !== this.m || call.name !== "shim_nh_poskey") return null;
    const core = call.save();
    if (!core.data) return null;
    return {
      session: this.index,
      start: this.start,
      name: call.name,
      args: call.args,
      core,
      files: saveFiles(this.m),
      open: openFiles(this.m).map(({ fd, path, position }) => ({ fd, path, position })),
      game: this.game.snapshot(),
      host: this.snapshot(),
    };
  }

  /**
   * Takes up a snapshot, once this core waits on the call it was taken at, and answers that wait as the snapshot's
   * core went on to; false while the core is yet to reach that call.
   */
  private async load(snapshot: CoreSnapshot): Promise<boolean> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const call = waitingCall();
    if (call?.core !== this.m || call.name !== snapshot.name || this.done) return false;
    this.loading = null;
    if (JSON.stringify(call.args) !== JSON.stringify(snapshot.args)) {
      this.stopped(`the snapshot was taken at ${snapshot.name} with other arguments`);
      return true;
    }
    try {
      call.load(snapshot.core);
    } catch (e) {
      this.stopped(`the snapshot couldn't be loaded: ${e instanceof Error ? e.message : String(e)}`);
      return true;
    }
    for (const file of saveFiles(this.m).keys()) if (!snapshot.files.has(file)) this.m.FS.unlink(`/save/${file}`);
    writeSaveFiles(this.m, snapshot.files);
    // #saveoptions rewrites it
    if (snapshot.game.configText !== null) this.m.FS.writeFile(CONFIG_FILE, snapshot.game.configText);
    for (const stream of openFiles(this.m)) {
      const kept = snapshot.open.find((f) => f.fd === stream.fd && f.path === stream.path);
      if (kept) stream.position = kept.position;
      else (this.m.FS as unknown as Streams).close(stream);
    }
    const missing = snapshot.open.find((f) => !openFiles(this.m).some((s) => s.fd === f.fd && s.path === f.path));
    if (missing) {
      this.stopped(`${missing.path} was open at the snapshot, and isn't in this core`);
      return true;
    }
    this.game!.restore(snapshot.game);
    this.restore(snapshot.host);
    this.hooks.loaded?.();
    const result = this.game!.callback(call.name, call.args);
    if (result instanceof Promise) void result.then(call.finish);
    else call.finish(result);
    return true;
  }

  /** The next line, which must have one of `tags`, after the marks that come before it. */
  private take(...tags: string[]): Line | null {
    for (;;) {
      if (this.done) return null;
      const line = this.session.recorded.get(this.at);
      if (!line) {
        this.stopWith("out");
        return null;
      }
      this.at++;
      if (tags.includes(line.tag)) return line;
      const marked = this.guard(() => this.mark(line), line);
      if (marked === null) return null;
      if (!marked) {
        this.fail(line, `expected ${tags.join(" or ")}`);
        return null;
      }
    }
  }

  /** Checks a line that marks where the core was, rather than answering it; false if it isn't one. */
  private mark(line: Line): boolean {
    const [first] = line.rest.split(" ");
    switch (line.tag) {
      case "ckpt":
        return true;
      case "now":
        this.clock = clockTime(Number(first));
        return true;
      case "T": {
        const turn = this.m._nhweb_moves();
        // older recordings have a time there, or nothing
        const sum = /^[0-9a-f]{4}$/.exec(line.rest.split(" ")[1] ?? "")?.[0];
        if (turn !== Number(first)) this.fail(line, `the core is at turn ${turn}`);
        else if (sum && sum !== turnSum(this.m)) this.fail(line, `the core's sum is ${turnSum(this.m)}`);
        return true;
      }
      case "=": {
        const check = checkLine(Number(first), this.m, this.status).slice(2);
        if (!sameCheck(check, line.rest)) this.fail(line, `the core shows ${check}`);
        return true;
      }
      case "lv": {
        if (!this.hooks.sameBuild || first === "-") return true;
        const hash = levelsHash(this.m);
        if (hash !== first) this.fail(line, `the game's files hash to ${hash}`);
        return true;
      }
      case "asc":
        this.game?.setAsciiMap(first === "1");
        return true;
      case "back":
        return true;
      case "reseed":
        if (!/^\d+$/.test(first) || !this.m._nhweb_reseed(Number(first))) this.fail(line, "the core can't take this seed now");
        return true;
      default:
        return false;
    }
  }

  /** Stops the session where it went differently; the core is left waiting, never answered again. */
  private fail(line: Line, why: string): void {
    if (this.done) return;
    this.diverged = true;
    this.failed?.(new ReplayError(`line ${line.at} (${line.tag} ${line.rest}): ${why}`));
    this.stopWith("out");
  }

  private stopWith(end: SessionEnd): void {
    this.done = true;
    // it would keep this core's memory once the core is let go
    const shared = (globalThis as { nethackGlobal?: { paused?: WaitingCall } }).nethackGlobal;
    if (shared?.paused?.core === this.m) delete shared.paused;
    this.finish(end);
  }

  /** `f`'s result, or null once it has thrown and failed the session. */
  private guard<T>(f: () => T, line?: Line): T | null {
    try {
      return f();
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      if (line) this.fail(line, why);
      else this.stopped(why);
      return null;
    }
  }
}

/** /save, by path under it. */
export function saveFiles(m: NetHackModule): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  const walk = (dir: string) => {
    for (const f of m.FS.readdir(`/save${dir}`)) {
      if (f === "." || f === "..") continue;
      const path = `${dir}/${f}`;
      if (m.FS.isDir(m.FS.stat(`/save${path}`).mode)) walk(path);
      else files.set(path.slice(1), m.FS.readFile(`/save${path}`));
    }
  };
  walk("");
  return files;
}

/** Puts files from saveFiles() into a new core's /save. */
export function writeSaveFiles(m: NetHackModule, files: Map<string, Uint8Array>): void {
  for (const [file, data] of files) {
    const parts = file.split("/");
    for (let i = 1; i < parts.length; i++) {
      const dir = `/save/${parts.slice(0, i).join("/")}`;
      if (!m.FS.analyzePath(dir).exists) m.FS.mkdir(dir);
    }
    m.FS.writeFile(`/save/${file}`, data);
  }
}

export type StartCore = (session: RecordedSession, files: Map<string, Uint8Array>, host: (m: NetHackModule) => ReplayHost) => Promise<void>;

/**
 * Starts a core for a session, with the session's options and config and
 * these /save files, its window calls answered by the host `host` makes.
 */
export type BootCore = StartCore & {
  /** The ruleset of the core it starts, the only one whose recordings it replays. */
  readonly ruleset: Ruleset;
};

export const bootOn = (ruleset: Ruleset, start: StartCore): BootCore => Object.assign(start, { ruleset });

/**
 * A replay as a state machine: lines pushed to its recording move it on, a session at a time, and a request from the
 * core that reaches the end of the lines so far is held until more are pushed. What a replay has come to is read from
 * its state: `files`, and `failed`, which rejects with a ReplayError where the game went differently.
 */
export class Replay {
  /** The files the last session left, while it has ended and no session has started since. */
  files: Map<string, Uint8Array> | null = null;
  readonly failed: Promise<never>;
  private host: ReplayHost | null = null;
  private waiters: (() => void)[] = [];

  constructor(
    readonly recording: Recording,
    boot: BootCore,
    hooks: ReplayHooks,
    /** A snapshot to go on from, rather than from the start: its session plays from its first command key on. */
    from?: CoreSnapshot,
  ) {
    const waiting = () => {
      hooks.waiting?.();
      for (const wake of this.waiters.splice(0)) wake();
    };
    this.failed = this.run(boot, { ...hooks, waiting }, from);
    void this.failed.catch(() => {});
  }

  /** Resolves the next time the replay waits for lines it hasn't been pushed. */
  waiting(): Promise<void> {
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  /** Leaves the core waiting for good. */
  stop(): void {
    this.host?.stop();
  }

  private async run(boot: BootCore, hooks: ReplayHooks, from?: CoreSnapshot): Promise<never> {
    const { recording } = this;
    const { sessions } = recording;
    const first = from?.session ?? 0;
    let files = from?.start ?? new Map<string, Uint8Array>();
    for (let i = first; ; i++) {
      while (!sessions[i]) {
        hooks.waiting?.();
        await recording.next();
      }
      if (i === first && recording.ruleset !== boot.ruleset) {
        const named = recording.rulesetLine;
        const where = named ? `line ${named.at} (ruleset ${named.rest})` : `the recording names no ruleset, so it's ${recording.ruleset}`;
        throw new ReplayError(`${where}: this core plays ${boot.ruleset}`);
      }
      const session = sessions[i];
      if (session.kind === "unrecorded") throw new ReplayError("the game's start wasn't recorded");
      if (session.kind === "new") files = new Map();
      else if (i > first) {
        if (!this.files) throw new ReplayError(`session ${i} wasn't saved, yet the next restores it`);
        files = this.files;
      }
      this.files = null;
      let core!: NetHackModule;
      await boot(session, files, (m) => {
        core = m;
        this.host = new ReplayHost(session, m, recording.utcOffset, hooks, i, files, i === from?.session ? from : null, recording);
        return this.host;
      });
      const host = this.host!;
      // a failure also finishes the session, so it must win when both are settled
      const end = await Promise.race([host.failure, host.finished]).finally(() => host.stop());
      this.files = end === "end" ? saveFiles(core) : null;
    }
  }
}

/**
 * Plays a whole recording, session by session. Rejects with a ReplayError where the game goes differently from how it
 * was recorded. Resolves, once the replay waits for a line the recording doesn't have, with the files a last session
 * that ended left behind.
 */
export async function replay(
  text: string,
  boot: BootCore,
  hooks: ReplayHooks,
  /** A snapshot to go on from, rather than from the start: its session plays from its first command key on. */
  from?: CoreSnapshot,
): Promise<Map<string, Uint8Array> | null> {
  const machine = new Replay(parseRecording(text), boot, hooks, from);
  // all of it is pushed, so where it waits for more is where it ends
  await Promise.race([machine.failed, machine.waiting()]);
  machine.stop();
  return machine.files;
}
