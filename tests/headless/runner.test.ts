import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, test } from "vitest";
import type { GameEvent, ReplayMessage, ReplayProgress } from "../../src/protocol";
import { applyEvents, type GameState, initialState } from "../../src/port/state";
import { ReplayRunner } from "../../src/worker/replay-runner";
import { type BootCore, replay } from "../../src/worker/replayer";
import { headlessBoot, until } from "./harness";

const TEXT = readFileSync(resolve(__dirname, "golden/valkyrie.txt"), "utf8");
// the last turn of the recording's first session, where a pause would take hold if the core never let go
const FIRST_SESSION_END = Math.max(
  ...[...TEXT.slice(0, TEXT.indexOf(" end save")).matchAll(/^\d+ T (\d+)\b/gm)].map((m) => Number(m[1])),
);

/** The last turn a recording reaches, where a replay of it holds once it's played it all. */
const lastTurnOf = (text: string) => Math.max(...[...text.matchAll(/^\d+ T (\d+)\b/gm)].map((m) => Number(m[1])));

// a runner left going would boot cores that take over the shim's shared helpers from the next test's
const running: ReplayRunner[] = [];
afterEach(() => {
  for (const r of running.splice(0)) r.stop();
});

type Boots = (current: () => boolean) => BootCore;

/** Changes what the core posts, or how long it takes, as a long game's core would. */
function postingThrough(wrap: (post: (events: GameEvent[]) => void, events: GameEvent[]) => void) {
  return (boots: Boots): Boots => (current) => (session, files, makeHost) =>
    boots(current)(session, files, (m) => {
      const host = makeHost(m);
      const post = host.post.bind(host);
      host.post = (events) => wrap(post, events);
      return host;
    });
}

// the recording's first session can otherwise finish within one of the runner's yields
const slowCore = postingThrough((post, events) => {
  const until = Date.now() + 2;
  while (Date.now() < until);
  post(events);
});
const withBells = postingThrough((post, events) => post([{ type: "bell" }, ...events]));

async function runner(turnsPerSecond: number, onEvents: (events: GameEvent[]) => void = () => {}, through: (boots: Boots) => Boots = (boots) => boots) {
  const seen: { progress: ReplayProgress } = {
    progress: { turn: 0, line: 0, playing: true, seeking: false, ended: null },
  };
  const r = new ReplayRunner(through(await headlessBoot()), {
    events: onEvents,
    replay: (m) => {
      if (m.type === "replay_progress") seen.progress = m.progress;
    },
  }, turnsPerSecond);
  running.push(r);
  r.start();
  r.extend(TEXT.replace(/\n$/, "").split("\n"));
  return { r, seen };
}

test("at full speed, a pause takes hold at once, not at the session's end", async () => {
  const { r, seen } = await runner(Infinity, () => {}, slowCore);
  await until(() => seen.progress.turn > 5);
  r.control({ action: "pause" });
  await until(() => r.idle);
  expect(seen.progress.ended).toBeNull();
  expect(seen.progress.turn).toBeLessThan(FIRST_SESSION_END);
}, 30000);

test("a seek to a recording line stops just past it, so what it did has happened, at that point's turn", async () => {
  const lines = TEXT.split("\n");
  // a key well into the first session, as a chronicle entry would name
  const target = lines.findIndex((l, i) => i > 200 && / k /.test(l)) + 1;
  const { r, seen } = await runner(2);
  r.control({ action: "seek", line: target });
  await until(() => !seen.progress.seeking && seen.progress.line > target);
  await until(() => r.idle);
  expect(seen.progress.playing).toBe(false);
  expect(seen.progress.line - target).toBeLessThan(10);
  const turnsBefore = [...lines.slice(0, seen.progress.line - 1).join("\n").matchAll(/^\d+ T (\d+)\b/gm)];
  expect(seen.progress.turn).toBe(Number(turnsBefore.at(-1)![1]));
}, 30000);

test("a seek to a line after a save and restore arrives in the later session, at that point's turn", async () => {
  const lines = TEXT.split("\n");
  const restored = lines.findIndex((l) => / session restore /.test(l));
  const target = lines.findIndex((l, i) => i > restored + 20 && / k /.test(l)) + 1;
  const { r, seen } = await runner(2);
  r.control({ action: "seek", line: target });
  await until(() => !seen.progress.seeking && seen.progress.line > target);
  await until(() => r.idle);
  expect(seen.progress.line).toBeGreaterThan(restored + 1);
  expect(seen.progress.turn).toBeGreaterThanOrEqual(FIRST_SESSION_END);
  const turnsBefore = [...lines.slice(0, seen.progress.line - 1).join("\n").matchAll(/^\d+ T (\d+)\b/gm)];
  expect(seen.progress.turn).toBe(Number(turnsBefore.at(-1)![1]));
}, 30000);

test("a seek asked to play on does, from where it arrives", async () => {
  // fast enough to see it go on, slow enough not to reach the end first
  const { r, seen } = await runner(32);
  r.control({ action: "seek", turn: 50, play: true });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 50);
  await until(() => seen.progress.turn > 60);
  expect(seen.progress).toMatchObject({ playing: true, ended: null });
}, 30000);

test("a pause during a seek asked to play on holds once it arrives", async () => {
  const { r, seen } = await runner(32, () => {}, slowCore);
  r.control({ action: "seek", turn: 80, play: true });
  r.control({ action: "pause" });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 80);
  await until(() => r.idle);
  expect(seen.progress.playing).toBe(false);
}, 30000);

test("a speed change and a seek straight after it leave the replay playing on", async () => {
  const { r, seen } = await runner(2);
  await until(() => seen.progress.turn >= 1);
  r.control({ action: "speed", turnsPerSecond: Infinity });
  r.control({ action: "seek", turn: 5 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 5);
  await until(() => r.idle);
  r.control({ action: "play" });
  await until(() => seen.progress.turn > 20);
}, 30000);

test("a step left pending doesn't stop the replay after a seek", async () => {
  const { r, seen } = await runner(Infinity);
  r.control({ action: "seek", turn: 10 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 10);
  r.control({ action: "speed", turnsPerSecond: 2 });
  r.control({ action: "step" });
  r.control({ action: "speed", turnsPerSecond: Infinity });
  r.control({ action: "seek", turn: 40 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 40);
  r.control({ action: "play" });
  await until(() => seen.progress.turn > 60);
}, 30000);

test("a step left pending doesn't stop the replay after a seek to its first turn", async () => {
  const { r, seen } = await runner(Infinity);
  r.control({ action: "seek", turn: 10 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 10);
  r.control({ action: "speed", turnsPerSecond: 2 });
  r.control({ action: "step" });
  r.control({ action: "speed", turnsPerSecond: Infinity });
  r.control({ action: "seek", turn: 1 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 1);
  r.control({ action: "play" });
  await until(() => seen.progress.turn > 20);
}, 30000);

test("at speed, the page gets the game in a few sends, and ends up showing the same", async () => {
  let everyEvent = 0;
  let expected = initialState();
  await replay(TEXT, (await headlessBoot())(() => true), {
    post: (events) => {
      everyEvent += events.length;
      expected = applyEvents(expected, events);
    },
    pace: () => Promise.resolve(),
    delay: () => Promise.resolve(),
    bones: () => undefined,
  });

  let shown = initialState();
  let sends = 0;
  const { r, seen } = await runner(Infinity, (events) => {
    sends++;
    shown = applyEvents(shown, events);
  });
  await until(() => r.idle && seen.progress.turn === lastTurnOf(TEXT));
  expect(seen.progress.ended).toBeNull();
  expect(sends).toBeLessThan(everyEvent / 10);
  expect(shown.map).toEqual(expected.map);
  expect(shown.status).toEqual(expected.status);
  expect(shown.messages).toEqual(expected.messages);
  expect(shown.cursor).toEqual(expected.cursor);
}, 30000);

test("a pause at speed shows the page all that has happened", async () => {
  let shown = initialState();
  const { r, seen } = await runner(Infinity, (events) => {
    shown = applyEvents(shown, events);
  }, slowCore);
  await until(() => seen.progress.turn > 5);
  r.control({ action: "pause" });
  await until(() => r.idle);
  expect(seen.progress.ended).toBeNull();
  const { state } = r as unknown as { state: GameState };
  expect(shown.map).toEqual(state.map);
  expect(shown.status).toEqual(state.status);
}, 30000);

test("bells are left out at speed, and kept at 1×", async () => {
  const bellFirst = async (turnsPerSecond: number) => {
    const bells: number[] = [];
    const { seen } = await runner(turnsPerSecond, (events) => {
      if (events.some((e) => e.type === "bell")) bells.push(1);
    }, withBells);
    await until(() => seen.progress.turn >= 1);
    return bells.length;
  };
  expect(await bellFirst(2)).toBeGreaterThan(0);
  expect(await bellFirst(Infinity)).toBe(0);
}, 30000);

test("at 16× the turn still moves on the page as the game plays", async () => {
  const { seen } = await runner(32);
  await until(() => seen.progress.turn >= 5);
  expect(seen.progress.ended).toBeNull();
}, 30000);

// two sessions, and a dig down to a new level in the second, between turns 201 and 206
const DIGS = readFileSync(resolve(__dirname, "golden/archeologist.txt"), "utf8");

/** A runner at full speed that keeps what the page would show, and counts the cores it starts. */
async function watching(text: string, turnsPerSecond = Infinity) {
  let shown = initialState();
  let cores = 0;
  const seen: { progress: ReplayProgress } = { progress: { turn: 0, line: 0, playing: true, seeking: false, ended: null } };
  const boots = await headlessBoot();
  const r = new ReplayRunner(
    (current) => (session, files, makeHost) => {
      cores++;
      return boots(current)(session, files, makeHost);
    },
    {
      events: (events) => (shown = applyEvents(shown, events)),
      replay: (m) => {
        if (m.type === "replay_progress") seen.progress = m.progress;
        else shown = m.state;
      },
    },
    turnsPerSecond,
  );
  running.push(r);
  r.start();
  if (text) r.extend(text.replace(/\n$/, "").split("\n"));
  return { r, seen, shown: () => view(shown), cores: () => cores };
}

const view = (s: GameState) => ({ map: s.map, status: s.status, inventory: s.inventory, messages: s.messages, cursor: s.cursor });

async function seekTo(w: Awaited<ReturnType<typeof watching>>, turn: number): Promise<void> {
  w.r.control({ action: "seek", turn });
  await until(() => !w.seen.progress.seeking && w.seen.progress.turn >= turn);
  await until(() => w.r.idle);
}

test("a seek back goes on from a snapshot, and shows the game as a seek from the start does", async () => {
  // back from the end over the dig down, which makes a level; back to the turn of the save, which the restore shares;
  // back into the first session; on across the save into the second; back to the start
  const turns = [205, 198, 150, 199, 2];
  // each first, as a core that boots takes over the shim's helpers from any core still to go on
  const expected = [];
  for (const turn of turns) {
    const fresh = await watching(DIGS);
    await seekTo(fresh, turn);
    expected.push({ turn: fresh.seen.progress.turn, shown: fresh.shown() });
    fresh.r.stop();
  }
  const w = await watching(DIGS);
  await until(() => w.r.idle && w.seen.progress.turn === lastTurnOf(DIGS));
  for (const [i, turn] of turns.entries()) {
    const cores = w.cores();
    await seekTo(w, turn);
    // from the second session's snapshot, not the start
    if (turn === 205) expect(w.cores() - cores).toBe(1);
    expect({ turn: w.seen.progress.turn, shown: w.shown() }).toEqual(expected[i]);
  }
}, 60000);

test("after a seek back, the replay plays on to the same end", async () => {
  const w = await watching(DIGS);
  await until(() => w.r.idle && w.seen.progress.turn === lastTurnOf(DIGS));
  const end = w.shown();
  await seekTo(w, 205);
  w.r.control({ action: "play" });
  await until(() => w.r.idle && !w.seen.progress.seeking && w.seen.progress.turn === lastTurnOf(DIGS));
  expect(w.seen.progress.ended).toBeNull();
  expect(w.shown()).toEqual(end);
}, 60000);

test("a seek ahead goes on from where the replay is, with no new core", async () => {
  const w = await watching(DIGS);
  await seekTo(w, 30);
  const cores = w.cores();
  await seekTo(w, 120);
  expect(w.cores()).toBe(cores);
  expect(w.seen.progress.turn).toBe(120);
}, 60000);

test("a step back goes to the turn before, as a seek there from the start shows it, and a step on returns", async () => {
  // the dig down takes the turn from 201 to 206
  const fresh = await watching(DIGS);
  await seekTo(fresh, 201);
  const expected = { turn: fresh.seen.progress.turn, shown: fresh.shown() };
  fresh.r.stop();
  const w = await watching(DIGS);
  await seekTo(w, 206);
  const at = { turn: w.seen.progress.turn, shown: w.shown() };
  w.r.control({ action: "back" });
  await until(() => !w.seen.progress.seeking && w.seen.progress.turn < 206);
  await until(() => w.r.idle);
  expect(expected.turn).toBe(201);
  expect({ turn: w.seen.progress.turn, shown: w.shown() }).toEqual(expected);
  expect(w.seen.progress.playing).toBe(false);
  w.r.control({ action: "step" });
  await until(() => w.seen.progress.turn > 201 && w.r.idle);
  expect({ turn: w.seen.progress.turn, shown: w.shown() }).toEqual(at);
}, 60000);

test("a step back leaves the page as it is until the turn before shows", async () => {
  const messages: ReplayMessage[] = [];
  const r = new ReplayRunner(await headlessBoot(), { events: () => {}, replay: (m) => messages.push(m) }, Infinity);
  running.push(r);
  r.start();
  r.extend(DIGS.replace(/\n$/, "").split("\n"));
  const progress = () => messages.findLast((m) => m.type === "replay_progress")?.progress;
  r.control({ action: "seek", turn: 206 });
  await until(() => progress()?.seeking === false && progress()!.turn >= 206);
  await until(() => r.idle);
  messages.length = 0;
  r.control({ action: "back" });
  await until(() => messages.length > 0 && r.idle);
  expect(messages.filter((m) => m.type === "replay_state")).toHaveLength(1);
  const shown = messages.flatMap((m) => (m.type === "replay_progress" ? [m.progress] : []));
  for (const p of shown) expect(p).toMatchObject({ turn: 201, seeking: false, playing: false });
}, 60000);

test("a step back from the recording's end leaves the end, and nothing steps back from the first turn", async () => {
  const w = await watching(DIGS);
  await until(() => w.r.idle && w.seen.progress.turn === lastTurnOf(DIGS));
  const last = w.seen.progress.turn;
  w.r.control({ action: "back" });
  await until(() => !w.seen.progress.seeking && w.seen.progress.turn < last);
  expect(w.seen.progress.ended).toBeNull();
  await seekTo(w, 1);
  const first = w.seen.progress.turn;
  w.r.control({ action: "back" });
  expect(w.seen.progress).toMatchObject({ seeking: false, turn: first });
}, 60000);

test("at 1×, a step shows the replay paused throughout, and the next step goes at once", async () => {
  const shownPlaying: boolean[] = [];
  const { r, seen } = await runner(2);
  r.control({ action: "seek", turn: 20 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 20);
  await until(() => r.idle);
  const watch = setInterval(() => shownPlaying.push(seen.progress.playing), 1);
  for (let i = 0; i < 5; i++) {
    const from = seen.progress.turn;
    const started = Date.now();
    r.control({ action: "step" });
    await until(() => seen.progress.turn > from && r.idle);
    // 1× plays a turn each half second
    expect(Date.now() - started).toBeLessThan(300);
  }
  clearInterval(watch);
  expect(shownPlaying).not.toContain(true);
}, 30000);

test("a seek leaves the page as it is until it arrives", async () => {
  const messages: ReplayMessage[] = [];
  const r = new ReplayRunner(await headlessBoot(), { events: () => {}, replay: (m) => messages.push(m) }, Infinity);
  running.push(r);
  r.start();
  r.extend(DIGS.replace(/\n$/, "").split("\n"));
  await until(() => r.idle && messages.findLast((m) => m.type === "replay_progress")?.progress.turn === lastTurnOf(DIGS));
  messages.length = 0;
  r.control({ action: "seek", turn: 150 });
  await until(() => messages.some((m) => m.type === "replay_progress" && !m.progress.seeking) && r.idle);
  expect(messages.filter((m) => m.type === "replay_state")).toHaveLength(1);
  expect(messages.findIndex((m) => m.type === "replay_state")).toBeGreaterThan(messages.findIndex((m) => m.type === "replay_progress" && m.progress.seeking));
}, 60000);

test("Play during a step plays on past the step's turn", async () => {
  const { r, seen } = await runner(20);
  r.control({ action: "seek", turn: 20 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 20);
  await until(() => r.idle);
  const from = seen.progress.turn;
  r.control({ action: "step" });
  r.control({ action: "play" });
  await until(() => seen.progress.turn >= from + 3);
  expect(seen.progress.playing).toBe(true);
}, 30000);

test("a live replay waits at the end of the lines so far, goes on as more come, and across a save and restore reaches the same end", async () => {
  const full = await watching(TEXT);
  await until(() => full.r.idle && full.seen.progress.turn === lastTurnOf(TEXT), 60000);
  const end = { turn: full.seen.progress.turn, shown: full.shown() };
  full.r.stop();

  const lines = TEXT.replace(/\n$/, "").split("\n");
  // a key well into the first session, just after a new turn, and the last line before it ends with a save
  const cut = lines.findIndex((l, i) => i > 200 && / k /.test(l) && / T /.test(lines[i - 1]!));
  const saved = lines.findIndex((l) => / end save/.test(l));
  const w = await watching(`${lines.slice(0, cut).join("\n")}\n`);
  await until(() => w.r.idle && w.seen.progress.turn > 0);
  expect(w.seen.progress.ended).toBeNull();
  const waitedAt = w.seen.progress.turn;
  // the turn the lines so far reach, as the game shows it
  expect(waitedAt).toBe(Math.max(...lines.slice(0, cut).flatMap((l) => /^\d+ T (\d+)/.exec(l)?.[1] ?? []).map(Number)));

  // up to the save, where the player's core stopped, and the session that restores it is still to come
  w.r.extend(lines.slice(cut, saved + 1));
  await until(() => w.r.idle && w.seen.progress.turn === FIRST_SESSION_END);
  expect(w.seen.progress.ended).toBeNull();
  expect(w.seen.progress.turn).toBeGreaterThan(waitedAt);

  // the session restoring it, which goes on from the save to the game's end, and waits there for whatever may come
  w.r.extend(lines.slice(saved + 1));
  await until(() => w.r.idle && w.seen.progress.turn === end.turn, 60000);
  expect(w.seen.progress.ended).toBeNull();
  expect({ turn: w.seen.progress.turn, shown: w.shown() }).toEqual(end);
}, 120000);

test("a seek under way when a restore comes in goes on to where it was going", async () => {
  const lines = TEXT.replace(/\n$/, "").split("\n");
  const saved = lines.findIndex((l) => / end save/.test(l));
  const w = await watching(`${lines.slice(0, saved + 1).join("\n")}\n`);
  // at the save, waiting for the session that restores it
  await until(() => w.r.idle && w.seen.progress.turn === FIRST_SESSION_END, 60000);
  w.r.control({ action: "seek", turn: 10 });
  w.r.extend(lines.slice(saved + 1));
  await until(() => !w.seen.progress.seeking && w.seen.progress.turn > 0, 60000);
  expect(w.seen.progress.turn).toBe(10);
  expect(w.seen.progress.playing).toBe(false);
}, 120000);

test("a live replay passes over an empty line, and stops at one it can't read", async () => {
  const lines = TEXT.replace(/\n$/, "").split("\n");
  const cut = lines.findIndex((l, i) => i > 200 && / k /.test(l) && / T /.test(lines[i - 1]!));
  const w = await watching(`${lines.slice(0, cut).join("\n")}\n`);
  await until(() => w.r.idle && w.seen.progress.turn > 0);
  const at = w.seen.progress.turn;
  const next = lines.findIndex((l, i) => i > cut && / T /.test(l));
  w.r.extend(["", ...lines.slice(cut, next + 1)]);
  await until(() => w.r.idle && w.seen.progress.turn > at);
  expect(w.seen.progress.ended).toBeNull();
  w.r.extend(["not a line"]);
  await until(() => w.seen.progress.ended !== null);
  expect(w.seen.progress.ended!.error).toBeTruthy();
}, 60000);

test("a seek past the lines so far of a live replay stops where they end", async () => {
  const lines = TEXT.replace(/\n$/, "").split("\n");
  const cut = lines.findIndex((l, i) => i > 200 && / k /.test(l) && / T /.test(lines[i - 1]!));
  const w = await watching(`${lines.slice(0, 120).join("\n")}\n`);
  await until(() => w.r.idle && w.seen.progress.turn > 0);
  w.r.extend(lines.slice(120, cut));
  w.r.control({ action: "seek", turn: 100_000 });
  await until(() => w.r.idle && !w.seen.progress.seeking);
  expect(w.seen.progress.turn).toBe(Math.max(...lines.slice(0, cut).flatMap((l) => /^\d+ T (\d+)/.exec(l)?.[1] ?? []).map(Number)));
}, 60000);

test("a live replay of a game with nothing written yet plays its first batch, to the player's first command", async () => {
  const lines = TEXT.replace(/\n$/, "").split("\n");
  const w = await watching("");
  // as the uploader sends it: everything up to where the core first waits for a command
  w.r.extend(lines.slice(0, lines.findIndex((l) => / k /.test(l))));
  await until(() => w.r.idle && w.seen.progress.turn > 0);
  expect(w.seen.progress.turn).toBe(1);
}, 60000);

test("lines that come while a live replay shows the turn it reached are played", async () => {
  const lines = TEXT.replace(/\n$/, "").split("\n");
  const cut = lines.findIndex((l, i) => i > 200 && / k /.test(l) && / T /.test(lines[i - 1]!));
  const reached = Number(/ T (\d+)/.exec(lines[cut - 1]!)![1]);
  const w = await watching(`${lines.slice(0, cut).join("\n")}\n`, 1);
  // a turn a second: it shows the turn, then waits a second before going on
  await until(() => w.seen.progress.turn === reached, 60000);
  const next = lines.findIndex((l, i) => i > cut && / T /.test(l));
  w.r.extend(lines.slice(cut, next + 1));
  await until(() => w.seen.progress.turn === reached + 1, 10000);
}, 90000);

test("a live replay boots a session only once its opening lines are there", async () => {
  const lines = TEXT.replace(/\n$/, "").split("\n");
  const restore = lines.findIndex((l) => / session restore /.test(l));
  const w = await watching(`${lines.slice(0, restore + 1).join("\n")}\n`);
  await until(() => w.r.idle && w.seen.progress.turn === FIRST_SESSION_END, 60000);
  w.r.extend(lines.slice(restore + 1));
  await until(() => w.r.idle && w.seen.progress.turn > FIRST_SESSION_END, 60000);
  expect(w.seen.progress.ended).toBeNull();
}, 120000);

test("a live replay whose lines run out in the middle of a command waits there for the rest", async () => {
  const lines = TEXT.replace(/\n$/, "").split("\n");
  // a seed the core reads partway through a command, as after a level change
  const cut = lines.findIndex((l, i) => i > 200 && / seed /.test(l) && !/ (?:seed|now) /.test(lines[i - 1]!));
  const w = await watching(`${lines.slice(0, cut).join("\n")}\n`);
  await until(() => w.r.idle);
  expect(w.seen.progress.ended).toBeNull();
  const next = lines.findIndex((l, i) => i > cut && / T /.test(l));
  w.r.extend(lines.slice(cut, next + 1));
  await until(() => w.r.idle && w.seen.progress.turn === Number(/ T (\d+)/.exec(lines[next]!)![1]));
  expect(w.seen.progress.ended).toBeNull();
}, 60000);
