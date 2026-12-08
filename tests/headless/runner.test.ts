import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, test } from "vitest";
import type { GameEvent, ReplayProgress } from "../../src/protocol";
import { applyEvents, type GameState, initialState } from "../../src/port/state";
import { ReplayRunner } from "../../src/worker/replay-runner";
import { type BootCore, replay } from "../../src/worker/replayer";
import { headlessBoot, until } from "./harness";

const TEXT = readFileSync(resolve(__dirname, "golden/valkyrie.txt"), "utf8");
// the last turn of the recording's first session, where a pause would take hold if the core never let go
const FIRST_SESSION_END = Math.max(
  ...[...TEXT.slice(0, TEXT.indexOf(" end save")).matchAll(/^\d+ T (\d+)\b/gm)].map((m) => Number(m[1])),
);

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

/** Counts the cores a replay boots, one each time it starts again. */
function countingBoots() {
  const count = { boots: 0 };
  const through = (boots: Boots): Boots => (current) => {
    count.boots++;
    return boots(current);
  };
  return { count, through };
}

async function runner(turnsPerSecond: number, onEvents: (events: GameEvent[]) => void = () => {}, through: (boots: Boots) => Boots = (boots) => boots) {
  const seen: { progress: ReplayProgress; state: GameState } = {
    progress: { turn: 0, line: 0, playing: true, seeking: false, ended: null, rewound: false },
    state: initialState(),
  };
  const r = new ReplayRunner(TEXT, through(await headlessBoot()), {
    events: (events) => {
      seen.state = applyEvents(seen.state, events);
      onEvents(events);
    },
    replay: (m) => {
      if (m.type === "replay_progress") seen.progress = m.progress;
      else seen.state = m.state;
    },
  }, turnsPerSecond);
  running.push(r);
  r.start();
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
  const { seen } = await runner(Infinity, (events) => {
    sends++;
    shown = applyEvents(shown, events);
  });
  await until(() => seen.progress.ended !== null);
  expect(seen.progress.ended).toEqual({ error: null });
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

test("a seek ahead carries on from where the replay is, without starting again", async () => {
  const { count, through } = countingBoots();
  const { r, seen } = await runner(Infinity, () => {}, through);
  r.control({ action: "seek", turn: 100 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 100);
  await until(() => r.idle);
  const before = count.boots;
  r.control({ action: "seek", turn: 200 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 200);
  await until(() => r.idle);
  expect(count.boots).toBe(before);
  expect(seen.progress.playing).toBe(false);
}, 30000);

test("a seek back among the turns kept shows that turn without starting again", async () => {
  const { count, through } = countingBoots();
  const { r, seen } = await runner(Infinity, () => {}, through);
  r.control({ action: "seek", turn: 200 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 200);
  await until(() => r.idle);
  const before = count.boots;
  r.control({ action: "seek", turn: 150 });
  expect(seen.progress).toMatchObject({ seeking: false, rewound: true, playing: false });
  expect(seen.progress.turn).toBeGreaterThanOrEqual(150);
  expect(seen.progress.turn).toBeLessThan(160);
  expect(count.boots).toBe(before);
}, 30000);

/** Steps back or on once, and waits for the turn shown to move. */
async function stepOnce(r: ReplayRunner, seen: { progress: ReplayProgress }, action: "back" | "step") {
  const from = seen.progress.turn;
  r.control({ action });
  await until(() => !seen.progress.seeking && seen.progress.turn !== from);
}

test("a step back shows the turn before from what was kept, and steps on return to where the replay is", async () => {
  const { count, through } = countingBoots();
  const { r, seen } = await runner(Infinity, () => {}, through);
  const states: Record<number, GameState> = {};
  r.control({ action: "seek", turn: 60 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 60);
  await until(() => r.idle);
  const at = seen.progress.turn;
  states[at] = seen.state;
  const before = count.boots;
  const turns: number[] = [];
  for (let i = 0; i < 5; i++) {
    await stepOnce(r, seen, "back");
    turns.push(seen.progress.turn);
    states[seen.progress.turn] = seen.state;
  }
  expect(count.boots).toBe(before);
  expect(turns).toEqual([...turns].sort((a, b) => b - a));
  expect(turns.at(-1)).toBeLessThan(at);
  expect(seen.progress.rewound).toBe(true);
  for (let i = 0; i < 5; i++) await stepOnce(r, seen, "step");
  expect(seen.progress.turn).toBe(at);
  expect(seen.progress.rewound).toBe(false);
  expect(seen.state.map).toEqual(states[at].map);
  expect(count.boots).toBe(before);
}, 30000);

test("a step back past the turns kept plays again from the start, and keeps the turns before it", async () => {
  const { count, through } = countingBoots();
  const { r, seen } = await runner(Infinity, () => {}, through);
  r.control({ action: "seek", turn: 250 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 250);
  await until(() => r.idle);
  // the 200 kept turns, then one more
  const lines = [...TEXT.matchAll(/(?:^|\n)\d+ T (\d+)/g)].map((m) => Number(m[1]));
  const kept = lines.filter((t) => t <= seen.progress.turn).length;
  for (let i = 0; i < Math.min(199, kept - 1); i++) {
    const from = seen.progress.turn;
    r.control({ action: "back" });
    expect(seen.progress.turn).toBeLessThan(from);
  }
  const before = count.boots;
  await stepOnce(r, seen, "back");
  expect(count.boots).toBe(before + 1);
  const landed = seen.progress.turn;
  await stepOnce(r, seen, "back");
  expect(seen.progress.turn).toBeLessThan(landed);
  expect(count.boots).toBe(before + 1);
}, 30000);

test("play from a turn stepped back to plays the kept turns, then the replay goes on", async () => {
  const { r, seen } = await runner(32);
  r.control({ action: "seek", turn: 60 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 60);
  await until(() => r.idle);
  const at = seen.progress.turn;
  for (let i = 0; i < 10; i++) await stepOnce(r, seen, "back");
  r.control({ action: "play" });
  await until(() => seen.progress.turn > at + 10);
  expect(seen.progress).toMatchObject({ playing: true, rewound: false, ended: null });
}, 30000);

test("a step back part way through a turn leaves the page on the turn stepped back to", async () => {
  let backNow: (() => void) | null = null;
  const backAfterPost = postingThrough((post, events) => {
    post(events);
    const back = backNow;
    backNow = null;
    back?.();
  });
  const { r, seen } = await runner(Infinity, () => {}, backAfterPost);
  // far enough to fill the turns the runner keeps
  r.control({ action: "seek", turn: 250 });
  await until(() => !seen.progress.seeking && seen.progress.turn >= 250);
  await until(() => r.idle);
  const at = seen.progress.turn;
  let shown: GameState | null = null;
  backNow = () => {
    r.control({ action: "back" });
    shown = seen.state;
  };
  r.control({ action: "step" });
  await until(() => shown !== null && r.idle);
  expect(seen.progress).toMatchObject({ turn: at, rewound: true });
  expect(seen.state).toBe(shown);
}, 30000);
