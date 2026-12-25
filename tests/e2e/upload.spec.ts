import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, type Page, type Response, type Route, test } from "@playwright/test";
import { rebuildRecording } from "../rebuild-recording";

const FIRESTORE = "http://127.0.0.1:8299";
const EMULATORS = /^http:\/\/127\.0\.0\.1:(8299|9299|5299)\//;

const online = (page: Page) => page.addInitScript(() => localStorage.removeItem("nethack.fixedInputs"));

/** A Continue button's text, which names the game's version while there's a choice of versions. */
const continueText = (name: string) => new RegExp(`^Continue Online as ${name}( \\(NetHack [\\d.]+\\))?$`);

const gameId = (page: Page) => page.evaluate(() => document.documentElement.dataset.serverGame!);

async function untilPlaying(page: Page, name: string, mode: "online" | "offline" = "online") {
  await page.goto(mode === "online" ? "/online/" : "/offline/");
  const play = page.getByRole("button", { name: mode === "online" ? /^Play Online/ : /^Play Offline/ });
  await play.waitFor();
  // a name kept from before is shown in place of the field
  const change = page.getByRole("button", { name: "Change Name" });
  if (await change.isVisible()) await change.click();
  await page.getByLabel("Who are you?").fill(name);
  if (mode === "online") {
    await page.getByRole("button", { name: "Play Online" }).click();
    await page.getByRole("button", { name: /^Start New Game/ }).click();
  } else {
    await page.getByRole("button", { name: "Play Offline" }).click();
  }
  const picker = page.getByRole("dialog", { name: "Choose your character" });
  await picker.waitFor();
  // a human can be any role, and roles the race can\'t play are disabled
  await picker.getByRole("listbox", { name: "Race" }).getByRole("option", { name: "human" }).click();
  await picker.getByRole("listbox", { name: "Role" }).getByRole("option", { name: /Valkyrie/ }).click();
  await picker.getByRole("listbox", { name: "Race" }).locator("button:not([disabled])").first().click();
  for (const group of ["Gender", "Alignment"]) await picker.getByRole("radiogroup", { name: group }).locator("button:not([disabled])").first().click();
  await picker.getByRole("button", { name: "Play" }).click();
  await afterPrompts(page);
}

async function afterPrompts(page: Page) {
  const dialog = page.getByRole("dialog");
  const playing = page.locator(".app[data-commanding]");
  for (;;) {
    await dialog.or(playing).first().waitFor();
    if (!(await dialog.isVisible())) return;
    const shown = await dialog.innerText();
    const button = dialog.getByRole("button", { name: /just start play|^OK$/i }).first();
    if (await button.isVisible()) await button.click();
    else await page.keyboard.press("Escape");
    await page.waitForFunction((shown) => document.querySelector<HTMLElement>('[role="dialog"]')?.innerText !== shown, shown, { polling: "raf" });
  }
}

async function pass(page: Page, turns: number) {
  for (let i = 0; i < turns; i++) await page.keyboard.type("ms");
  await page.locator(".app[data-commanding]").waitFor({ state: "attached" });
}

async function quit(page: Page): Promise<string> {
  const { over, release } = await endGame(page);
  // the recording comes from the game's end, with what's still to send carrying on behind its replay
  await over.getByRole("button", { name: "Replay" }).click();
  const bar = page.getByRole("toolbar", { name: "Replay" });
  const [download] = await Promise.all([page.waitForEvent("download"), bar.getByRole("button", { name: "Download" }).click()]);
  // a score that comes once the player is watching leaves them there
  await release();
  return readFileSync(await download.path(), "utf8");
}

/** Quits the game, as far as the end screen. */
const SCORING = /\/score$/;
const GAME_PAGE = /\/g\/[A-Za-z0-9_-]{22}$/;

/**
 * Quits the game, as far as the end screen, which stays while the server's scoring is held. `release` lets it through,
 * and the game's page opens; the dev server has none, so a stand-in answers for it.
 */
async function endGame(page: Page) {
  const held: Route[] = [];
  await page.route(SCORING, (route) => void held.push(route));
  await page.route(GAME_PAGE, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>The game's page</title>" }));
  const release = async () => {
    await page.unroute(SCORING);
    for (const route of held) await route.continue();
  };
  await page.keyboard.press("#");
  await page.keyboard.type("quit");
  await page.keyboard.press("Enter");
  await page.keyboard.press("y");
  const dialog = page.getByRole("dialog");
  const over = page.getByRole("dialog", { name: "The game is over" });
  for (;;) {
    await dialog.first().waitFor();
    if (await over.isVisible()) break;
    const shown = await dialog.innerText();
    await page.keyboard.press("n");
    await page.waitForFunction((shown) => document.querySelector<HTMLElement>('[role="dialog"]')?.innerText !== shown, shown, { polling: "raf" });
  }
  return { over, release };
}

interface Stored {
  id: string;
  lines: string;
  sentAt: string;
  receivedAt: string;
}

/** Every batch of a game under any account, read as the server would, past the rules. */
async function stored(page: Page, game: string): Promise<Stored[]> {
  const response = await page.request.post(`${FIRESTORE}/v1/projects/demo-nethack/databases/(default)/documents:runQuery`, {
    headers: { Authorization: "Bearer owner" },
    data: { structuredQuery: { from: [{ collectionId: "batches", allDescendants: true }] } },
  });
  const rows = (await response.json()) as { document?: { name: string; fields: Record<string, { stringValue?: string; integerValue?: string; timestampValue?: string }> } }[];
  return rows
    .filter((r) => r.document?.name.includes(`/games/${game}/`))
    .map((r) => ({
      id: r.document!.name.split("/").at(-1)!,
      lines: r.document!.fields.lines.stringValue!,
      sentAt: r.document!.fields.sentAt.integerValue!,
      receivedAt: r.document!.fields.receivedAt.timestampValue!,
    }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

interface Logged {
  method: string;
  turn?: number;
  inject?: boolean;
  seed?: number;
  now?: number;
  validTurns?: number;
  askAheadTurns?: number;
  utcOffset?: number;
  recordingSha256?: string;
  level?: string;
  hash?: string;
}

/** A game's request log, oldest first, read as the server would. */
async function requests(page: Page, game: string): Promise<Logged[]> {
  const response = await page.request.post(`${FIRESTORE}/v1/projects/demo-nethack/databases/(default)/documents:runQuery`, {
    headers: { Authorization: "Bearer owner" },
    data: { structuredQuery: { from: [{ collectionId: "requests", allDescendants: true }], orderBy: [{ field: { fieldPath: "receivedAt" } }] } },
  });
  type Fields = Record<string, { stringValue?: string; integerValue?: string; mapValue?: { fields: Record<string, { integerValue?: string; booleanValue?: boolean; stringValue?: string }> } }>;
  const rows = (await response.json()) as { document?: { name: string; fields: Fields } }[];
  return rows
    .filter((r) => r.document?.name.includes(`/games/${game}/`))
    .map((r) => {
      const { method, input, output } = r.document!.fields;
      const number = (value?: { integerValue?: string }) => (value?.integerValue === undefined ? undefined : Number(value.integerValue));
      return {
        method: method.stringValue!,
        turn: number(input.mapValue?.fields.turn),
        inject: input.mapValue?.fields.inject?.booleanValue,
        seed: number(output.mapValue?.fields.seed),
        now: number(output.mapValue?.fields.now),
        validTurns: number(output.mapValue?.fields.validTurns),
        askAheadTurns: number(output.mapValue?.fields.askAheadTurns),
        utcOffset: number(input.mapValue?.fields.utcOffset),
        recordingSha256: output.mapValue?.fields.recordingSha256?.stringValue,
        level: input.mapValue?.fields.level?.stringValue,
        hash: output.mapValue?.fields.hash?.stringValue,
      };
    });
}

/** The saves this browser keeps of online games it saved, with the hash of the recording each was saved at. */
const keptSaves = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ game: string; recording: string }[]>((resolve, reject) => {
        const r = indexedDB.open("nethack-online-saves", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("saves", { keyPath: "game" });
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          const all = r.result.transaction("saves").objectStore("saves").getAll();
          all.onsuccess = () => {
            r.result.close();
            resolve(all.result.map(({ game, recording }) => ({ game, recording })));
          };
        };
      }),
  );

async function expectUploaded(page: Page, game: string, text: string): Promise<Stored[]> {
  await expect.poll(async () => rebuildRecording(await stored(page, game)), { timeout: 30_000 }).toBe(text);
  return stored(page, game);
}

/** Sweeps everything on the emulators, as the server's schedule would, and reads the game back. */
function sweepAndRead(game: string): { recording: string; batches: number; segments: number; finished?: boolean; validation?: Record<string, unknown>; xlog?: string; result?: Record<string, unknown> } {
  const out = execFileSync("node", ["lib/scripts/sweep-and-read.js", game], { cwd: "../nethack-server/functions", encoding: "utf8" });
  // the server's own logging goes to stdout too, ahead of the answer
  return JSON.parse(out.trim().split("\n").at(-1)!);
}

test("a game swept during and after play can be rebuilt from its archive and replayed", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `Sw${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 3);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  const during = sweepAndRead(game);
  expect(during.finished).toBe(false);
  expect(during.segments).toBe(1);
  const swept = (await stored(page, game)).length;
  expect(swept).toBeGreaterThan(0);

  await pass(page, 3);
  const text = await quit(page);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(swept);
  await expect.poll(() => page.evaluate((game) => localStorage.getItem(`nethack.upload.game.${game}`), game), { timeout: 15_000 }).toBeNull();
  const after = sweepAndRead(game);
  expect(after.recording).toBe(text);
  expect(after.finished).toBe(true);
  expect(after.segments).toBe(1);

  await page.evaluate((rebuilt) => localStorage.setItem("nethack.lastGame", rebuilt), after.recording);
  await page.goto("/offline/watch/");
  const bar = page.getByRole("toolbar", { name: "Replay" });
  await bar.getByLabel("Speed").selectOption({ label: "Max" });
  await expect(bar.locator(".replay-turn")).toHaveText(/^Turn (\d+) of \1$/, { timeout: 20_000 });
  await expect(bar).not.toContainText("no longer available");
});

test("a whole game can be rebuilt from the server and replayed", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `Up${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 3);
  await page.waitForTimeout(1200);
  await pass(page, 3);
  const text = await quit(page);

  const batches = await expectUploaded(page, game, text);
  expect(batches.length).toBeGreaterThan(1);
  for (const b of batches) {
    expect(Number(b.sentAt)).toBeGreaterThan(0);
    expect(Date.parse(b.receivedAt)).toBeGreaterThan(0);
  }

  // the one sign-in serves both the database and the function
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.serverUid)).toBeTruthy();
  const uid = await page.evaluate(() => document.documentElement.dataset.serverUid!);
  const direct = await page.request.get(
    `${FIRESTORE}/v1/projects/demo-nethack/databases/(default)/documents/users/${uid}/games/${game}/batches?pageSize=1`,
    { headers: { Authorization: "Bearer owner" } },
  );
  expect(((await direct.json()) as { documents?: unknown[] }).documents).toHaveLength(1);

  await page.evaluate((rebuilt) => localStorage.setItem("nethack.lastGame", rebuilt), rebuildRecording(batches));
  await page.goto("/offline/watch/");
  const bar = page.getByRole("toolbar", { name: "Replay" });
  await bar.getByLabel("Speed").selectOption({ label: "Max" });
  await expect(bar.locator(".replay-turn")).toHaveText(/^Turn (\d+) of \1$/, { timeout: 20_000 });
  await expect(bar).not.toContainText("no longer available");
});

test("a game reloaded part way through is still whole on the server", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `Re${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 5);
  await page.waitForTimeout(1200);
  await pass(page, 2);
  await page.reload();
  await page.locator(".stats-title").waitFor({ timeout: 15_000 });
  await afterPrompts(page);
  await pass(page, 3);
  const text = await quit(page);
  expect(text).toMatch(/^\d+ back /m);
  await expectUploaded(page, game, text);
});

test("a write that arrives but whose answer is lost isn't stored twice or lost", async ({ page }) => {
  await online(page);
  let dropped = 0;
  await page.route(/\/documents:commit/, async (route) => {
    if (dropped++ % 2) return route.continue();
    await route.fetch();
    await route.abort();
  });
  await untilPlaying(page, `Lo${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 3);
  const text = await quit(page);
  await expect.poll(() => dropped, { timeout: 15_000 }).toBeGreaterThan(1);
  // sent again and taken as already there, which is the end of it
  await expect.poll(() => page.evaluate((game) => localStorage.getItem(`nethack.upload.game.${game}`), game), { timeout: 15_000 }).toBeNull();
  await expectUploaded(page, game, text);
});

test("a game's seeds, time and id are the server's, and every ask is in its log", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `Se${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 2);
  const text = await quit(page);
  await expectUploaded(page, game, text);

  expect(text).toContain(` uuid ${game}\n`);
  const log = await requests(page, game);
  expect(log[0].method).toBe("startGame");
  const asked = log.filter((r) => r.method === "seed" && !r.inject);
  expect(asked[0]).toMatchObject({ turn: 0, validTurns: expect.any(Number) });
  const seeds = [...text.matchAll(/^\d+ seed (\d+)$/gm)].map((m) => Number(m[1]));
  // a new game asks once at its start: the core's seeds count up from that one answer
  expect(seeds.length).toBeGreaterThan(1);
  expect(seeds).toEqual(seeds.map((_, i) => (asked[0].seed! + i) >>> 0));
  const times = new Set(log.filter((r) => r.method === "seed").map((r) => r.now));
  for (const [, now] of text.matchAll(/^\d+ now (\d+)$/gm)) expect(times).toContain(Number(now));
});

test("a game saved and restored carries on as the same game", async ({ page }) => {
  await online(page);
  const name = `Sv${Date.now() % 100000}`;
  await untilPlaying(page, name);
  const game = await gameId(page);
  await pass(page, 3);
  await page.keyboard.press("#");
  await page.keyboard.type("save");
  await page.keyboard.press("Enter");
  await page.keyboard.press("y");
  await page.waitForURL((url) => !url.pathname.includes("/play"), { timeout: 15_000 });

  expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).not.toContain("/save");
  // as on another device, so it comes back by replay
  await page.evaluate(() => new Promise((resolve) => (indexedDB.deleteDatabase("nethack-online-saves").onsuccess = resolve)));
  await page.goto(`/online/play/?name=${name}`);
  await page.locator(".stats-title").waitFor({ timeout: 15_000 });
  await afterPrompts(page);
  expect(await gameId(page)).toBe(game);
  expect((await requests(page, game)).filter((r) => r.method === "seed" && !r.inject).some((r) => r.turn! > 0)).toBe(true);
  await pass(page, 2);
  const text = await quit(page);
  expect(text).toMatch(/ session restore /);
  await expectUploaded(page, game, text);
  expect((await requests(page, game)).filter((r) => r.method === "startGame")).toHaveLength(1);
});

test("a new game gets its own ID, and the old one stays in flight to come back to", async ({ page }) => {
  await online(page);
  const name = `De${Date.now() % 100000}`;
  await untilPlaying(page, name);
  const old = await gameId(page);
  await pass(page, 2);
  await expect.poll(async () => (await stored(page, old)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1200);
  const before = rebuildRecording(await stored(page, old));

  await page.goto(`/online/play/?name=${name}&new`);
  await page.getByRole("dialog", { name: "Choose your character" }).waitFor({ timeout: 15_000 });
  await expect.poll(() => gameId(page)).not.toBe(old);
  await page.goto(`/online/play/?name=${name}&game=${old}`);
  await page.locator(".stats-title").waitFor({ timeout: 15_000 });
  await afterPrompts(page);
  expect(await gameId(page)).toBe(old);
  await pass(page, 2);
  const text = await quit(page);
  expect(text.startsWith(before)).toBe(true);
  await expectUploaded(page, old, text);
});

test("a game playing in two tabs tells the one that loses, and its lines stay out", async ({ page, context }) => {
  await online(page);
  const name = `Tw${Date.now() % 100000}`;
  await untilPlaying(page, name);
  const game = await gameId(page);
  await pass(page, 1);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1200);

  const other = await context.newPage();
  await online(other);
  await other.goto(`/online/play/?name=${name}&game=${game}`);
  await other.locator(".stats-title").waitFor({ timeout: 15_000 });
  await afterPrompts(other);
  await pass(other, 2);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(1);
  await pass(page, 2);
  await expect(page.getByRole("status").filter({ hasText: "played elsewhere" })).toBeVisible({ timeout: 10_000 });
});

/** Answers `resumeGame` with its recording changed. */
function changeRecording(page: Page, change: (recording: string) => string) {
  return page.route(/\/europe-west1\/user$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { result?: { recording?: string } };
    if (body.result?.recording) body.result.recording = change(body.result.recording);
    await route.fulfill({ response, json: body });
  });
}

const breakSum = (text: string, which: number) => {
  let seen = 0;
  return text.replace(/^(\d+ T \d+ )\w+$/gm, (line, head: string) => (seen++ === which ? `${head}ffff` : line));
};

test("a game that can't be replayed says so, and leaves the way to a new one", async ({ page }) => {
  await online(page);
  const name = `Lo${Date.now() % 100000}`;
  await untilPlaying(page, name);
  const old = await gameId(page);
  await pass(page, 2);
  await expect.poll(async () => (await stored(page, old)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1200);

  await changeRecording(page, (text) => breakSum(text, 0));
  await page.reload();
  const lost = page.getByRole("link", { name: "Start a new game" });
  await lost.waitFor({ timeout: 15_000 });
  await page.unroute(/\/europe-west1\/user$/);
  await lost.click();
  await page.getByRole("dialog", { name: "Choose your character" }).waitFor({ timeout: 15_000 });
  await expect.poll(() => gameId(page)).not.toBe(old);
});

test("a game that goes differently partway can't be brought back", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `Cu${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 5);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1200);
  const before = rebuildRecording(await stored(page, game));

  await changeRecording(page, (text) => breakSum(text, 3));
  await page.reload();
  await page.getByRole("link", { name: "Start a new game" }).waitFor({ timeout: 15_000 });
  // nothing from the page that went differently reaches the server
  await page.waitForTimeout(1200);
  expect(rebuildRecording(await stored(page, game))).toBe(before);
});

test("keys typed while a game comes back are dropped, not played unseen", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `Bl${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 2);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1200);

  await page.route(/\/europe-west1\/user$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.reload();
  await page.locator(".app").waitFor({ timeout: 15_000 });
  // past the moment the page starts listening, and at a person's pace
  await page.waitForTimeout(400);
  await page.keyboard.type("sss", { delay: 120 });
  await page.locator(".app[data-commanding]").waitFor({ timeout: 15_000 });
  await page.unroute(/\/europe-west1\/user$/);
  const text = await quit(page);
  expect(text.slice(text.search(/^\d+ back /m))).toMatch(/^\d+ back \S+\n(?:(?!\d+ k ).*\n)*\d+ k 35\n/);
});

test("the clock after a game comes back is the server's", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `Cl${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 2);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1200);
  const issued = 1_700_000_000;
  await page.route(/\/europe-west1\/user$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { result?: { recording?: string; now?: number } };
    if (body.result?.recording) body.result.now = issued;
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  await page.locator(".stats-title").waitFor({ timeout: 15_000 });
  await afterPrompts(page);
  const text = await quit(page);
  const after = text.slice(text.search(/^\d+ back /m));
  expect(/^\d+ now (\d+)$/m.exec(after)?.[1]).toBe(String(issued));
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("an online game leaves the offline last-game replay alone", async ({ page }) => {
  await online(page);
  await page.addInitScript(() => localStorage.setItem("nethack.lastGame", "offline game"));
  await untilPlaying(page, `Rp${Date.now() % 100000}`);
  await pass(page, 1);
  const game = await gameId(page);
  await quit(page);
  await expect(page.locator(".stats-title")).toContainText("Rp");
  expect(await page.evaluate(() => localStorage.getItem("nethack.lastGame"))).toBe("offline game");
  // a reload watches it from the server, not the offline last game
  expect(new URL(page.url()).searchParams.get("game")).toBe(game);
  expect(new URL(page.url()).pathname).toBe("/online/watch/");
  await expect.poll(async () => (await stored(page, game)).map((b) => b.lines).join("\n"), { timeout: 10_000 }).toMatch(/\d+ end over/);
  await page.reload();
  await expect(page.getByText(/Turn \d+ of \d+/)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".stats-title")).toContainText("Rp");
});

const ALL_MATCH = { seeds: true, times: true, id: true, timeZone: true, config: true };

test("a real game, reloaded, saved and restored, validates on the server's core as matching everything", async ({ page }) => {
  await online(page);
  const name = `Va${Date.now() % 100000}`;
  await untilPlaying(page, name);
  const game = await gameId(page);
  await pass(page, 3);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1200);
  await page.reload();
  await page.locator(".stats-title").waitFor({ timeout: 15_000 });
  await afterPrompts(page);
  await pass(page, 3);
  await page.keyboard.press("#");
  await page.keyboard.type("save");
  await page.keyboard.press("Enter");
  await page.keyboard.press("y");
  await page.waitForURL((url) => !url.pathname.includes("/play"), { timeout: 15_000 });
  const [kept] = await keptSaves(page);
  expect(kept.game).toBe(game);
  await page.goto(`/online/play/?name=${name}&game=${game}`);
  await page.locator(".stats-title").waitFor({ timeout: 15_000 });
  await afterPrompts(page);
  // restored from the save kept here, which was for the very recording the server gave back
  expect((await requests(page, game)).filter((r) => r.method === "resumeGame").at(-1)!.recordingSha256).toBe(kept.recording);
  expect(await keptSaves(page)).toEqual([]);
  await pass(page, 3);
  const text = await quit(page);
  await expectUploaded(page, game, text);

  const { validation, xlog, result } = sweepAndRead(game);
  expect(validation).toMatchObject({ replayed: true, matches: ALL_MATCH, cutBacks: 0 });
  expect(xlog).toContain(`name=${name}\t`);
  expect(result).toMatchObject({ name, death: "quit", role: "Val", player: expect.any(String), endedAt: expect.stringMatching(/Z$/) });
  expect(validation!.resumes).toBeGreaterThanOrEqual(2);
});

test("seeds are injected from the server on the timetable the recording holds, and the game still validates", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `In${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 35);
  const text = await quit(page);
  await expectUploaded(page, game, text);

  let turn = 0;
  const turns: number[] = [];
  const injected: { turn: number; seed: number; next: number; ahead: number }[] = [];
  for (const [, tag, rest] of text.matchAll(/^\d+ (T|reseed) (.*)$/gm)) {
    const [first, next, ahead] = rest.split(" ").map(Number);
    if (tag === "T") turns.push((turn = first));
    else injected.push({ turn, seed: first, next, ahead });
  }
  const answers = (await requests(page, game)).filter((r) => r.method === "seed" && r.inject);
  expect(injected.length).toBeGreaterThan(1);
  // from turn 1, each at the first turn at or past the point the one before set, and the server's for that point
  let point = 1;
  for (const r of injected) {
    const answer = answers.find((a) => a.turn === point)!;
    expect(r).toEqual({ turn: turns.find((t) => t >= point), seed: answer.seed, next: point + answer.validTurns!, ahead: answer.askAheadTurns });
    point = r.next;
  }
  const { validation } = sweepAndRead(game);
  expect(validation).toMatchObject({ replayed: true, matches: ALL_MATCH });
});

const STORAGE = "http://127.0.0.1:9399";
const BONES_SLOT = (level: string) => `${FIRESTORE}/v1/projects/demo-nethack/databases/(default)/documents/bonesPools/nethack-5.0.0/levels/${level}`;

test("a game that finds bones waiting takes them from the server, comes back and is watched with them, and validates", async ({ page }) => {
  test.setTimeout(300_000);
  // a dead hero's bones for level 1, from a debug-mode game on this core, put where the server keeps them
  const { level, hash, bones } = JSON.parse(readFileSync("tests/e2e/bones.json", "utf8")) as { level: string; hash: string; bones: string };
  const owner = { Authorization: "Bearer owner" };
  const put = await page.request.post(`${STORAGE}/upload/storage/v1/b/demo-nethack.appspot.com/o?uploadType=media&name=${encodeURIComponent(`bones/${hash}`)}`, {
    headers: { ...owner, "Content-Type": "application/octet-stream" },
    data: Buffer.from(bones, "base64"),
  });
  expect(put.ok()).toBe(true);
  const fill = () => page.request.patch(BONES_SLOT(level), { headers: owner, data: { fields: { hash: { stringValue: hash } } } });
  expect((await fill()).ok()).toBe(true);
  const fetched: string[] = [];
  page.on("request", (r) => {
    if (/\/publicApi$/.test(r.url()) && r.method() === "POST") {
      const { method, input } = (r.postDataJSON() as { data: { method: string; input: { hash?: string } } }).data;
      if (method === "bonesFile") fetched.push(input.hash!);
    }
  });

  // the core looks for bones on a new level one time in three, so new games until one does
  await online(page);
  let game = "";
  let name = "";
  for (let tries = 0; tries < 15 && !game; tries++) {
    name = `Bo${Date.now() % 100000}`;
    await untilPlaying(page, name);
    const id = await gameId(page);
    const asked = (await requests(page, id)).filter((r) => r.method === "bones");
    if (asked.length) {
      expect(asked).toMatchObject([{ level, hash }]);
      game = id;
    }
  }
  expect(game).not.toBe("");
  // taken: the next game to reach level 1 finds none
  expect((await page.request.get(BONES_SLOT(level), { headers: owner })).status()).toBe(404);
  await expect.poll(async () => (await stored(page, game)).map((b) => b.lines).join("\n"), { timeout: 10_000 }).toMatch(new RegExp(`^\\d+ bones ${level} ${hash}$`, "m"));

  // back by replay, which needs the bones from the server, as this browser never kept them
  await pass(page, 2);
  await page.waitForTimeout(1200);
  await page.reload();
  await page.locator(".stats-title").waitFor({ timeout: 15_000 });
  await afterPrompts(page);
  expect(fetched).toEqual([hash]);
  await pass(page, 2);
  // the game's own replay, at its end
  const text = await quit(page);
  expect(fetched).toEqual([hash, hash]);
  await expectUploaded(page, game, text);
  const { validation } = sweepAndRead(game);
  expect(validation).toMatchObject({ replayed: true, matches: ALL_MATCH });

  // and watched from the landing page
  await page.goto("/online/");
  const row = page.locator(".your-games li", { hasText: name });
  await row.getByRole("link").click();
  await expect(page.getByText(/Turn [1-9]\d* of \d+/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("This replay is no longer available.")).toHaveCount(0);
  expect(fetched).toEqual([hash, hash, hash]);
});

test("a game just ended shows its own score at once, then opens its page once the server has scored it", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `Sc${Date.now() % 100000}`);
  const game = await gameId(page);
  const playing = new URL(page.url());
  await pass(page, 3);
  const scoring: string[] = [];
  const throughs: string[] = [];
  page.on("request", (r) => {
    if (/\/score$/.test(r.url()) && r.method() === "POST") {
      const { method, input } = (r.postDataJSON() as { data: { method: string; input: { through?: string } } }).data;
      scoring.push(method);
      if (input.through) throughs.push(input.through);
    }
    if (/\/v1\/games\/[^/]+\.json$/.test(r.url())) scoring.push("gamePage");
  });
  const { over, release } = await endGame(page);
  // the game's own count, while the server confirms it
  await expect(over.getByRole("progressbar", { name: "Confirming your score" })).toBeVisible();
  await expect(over.getByText(/You scored [\d,]+ points?\./)).toBeVisible();
  await release();
  await page.waitForURL(GAME_PAGE, { timeout: 60_000 });
  // the page knows it's this tab's game, to offer the next one
  expect(JSON.parse((await page.evaluate(() => sessionStorage.getItem("nethack.justFinished")))!)).toEqual({ game, again: playing.pathname + playing.search, signIn: "/online/?signin" });
  // scored once, through the batch that reached the first question after the death, before the game's end was sent
  expect(scoring.filter((m) => m === "scoreGame")).toHaveLength(1);
  const batches = await stored(page, game);
  const through = batches.find((b) => b.id === throughs[0])!;
  expect(through.lines).not.toMatch(/ end over$/m);
  expect(batches.some((b) => / end over$/m.test(b.lines) && b.id > through.id)).toBe(true);
  // with its page's data asked for then too, so the page doesn't wait for it
  expect(scoring.filter((m) => m === "gamePage")).toHaveLength(1);
});

test("with the server out of reach, a new game waits and says so, then starts", async ({ page }) => {
  await online(page);
  await page.route(EMULATORS, (route) => route.abort());
  await page.goto(`/online/play/?new&name=Wa${Date.now() % 100000}`);
  const waiting = page.getByRole("status").filter({ hasText: "Waiting for the server" });
  await waiting.waitFor({ timeout: 15_000 });
  await page.unroute(EMULATORS);
  await page.getByRole("dialog", { name: "Choose your character" }).waitFor({ timeout: 20_000 });
  await expect(waiting).toHaveCount(0);
});

test.describe("in Tokyo", () => {
  test.use({ timezoneId: "Asia/Tokyo" });

  test("the landing page lists games in flight, goes back to one, and starts new ones on UTC wherever the player is", async ({ page }) => {
    await online(page);
    const name = `Li${Date.now() % 100000}`;
    await page.goto("/online/");
    await page.getByLabel("Who are you?").fill(name);
    await page.getByRole("button", { name: "Play Online" }).click();
    await page.getByRole("button", { name: `Start New Game as ${name}` }).click();
    const picker = page.getByRole("dialog", { name: "Choose your character" });
    await picker.waitFor({ timeout: 15_000 });
    // a human can be any role, and roles the race can\'t play are disabled
    await picker.getByRole("listbox", { name: "Race" }).getByRole("option", { name: "human" }).click();
    await picker.getByRole("listbox", { name: "Role" }).getByRole("option", { name: /Valkyrie/ }).click();
    await picker.getByRole("listbox", { name: "Race" }).locator("button:not([disabled])").first().click();
    for (const group of ["Gender", "Alignment"]) await picker.getByRole("radiogroup", { name: group }).locator("button:not([disabled])").first().click();
    await picker.getByRole("button", { name: "Play" }).click();
    await afterPrompts(page);
    const game = await gameId(page);
    await pass(page, 2);
    await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(1200);

    await page.goto("/online/");
    const first = page.locator(".start-card button").first();
    await expect(first).toHaveText(continueText(name));
    await expect(first).toHaveClass(/primary/);
    await page.getByRole("button", { name: `Play Online as ${name}` }).click();
    await page.locator(".online-games").getByRole("link", { name: new RegExp(name) }).click();
    await page.locator(".stats-title").waitFor({ timeout: 15_000 });
    await afterPrompts(page);
    expect(await gameId(page)).toBe(game);
    // with the score held, the end screen stays to start a new game from
    const { over } = await endGame(page);
    await expect.poll(async () => (await stored(page, game)).map((b) => b.lines).join("\n"), { timeout: 10_000 }).toMatch(/ session new \S+ tz=\+00:00/);

    // New Game reloads this page
    await over.getByRole("button", { name: "New Game" }).click();
    await expect.poll(async () => [undefined, game].includes(await gameId(page))).toBe(false);
    expect((await requests(page, await gameId(page)))[0].utcOffset).toBe(0);

    await page.goto("/online/");
    await page.getByRole("button", { name: `Play Online as ${name}` }).click();
    await page.getByRole("button", { name: /^Start New Game/ }).waitFor();
    await expect(page.locator(".online-games").getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
  });
});

test("the landing page can be left while the server hangs, and focus follows the choice", async ({ page }) => {
  await page.route(/\/europe-west1\/user$/, () => {});
  await page.goto("/online/");
  // a first visit doesn't know yet whether the player is signed in, so offers neither
  await expect(page.locator(".landing-bar").getByRole("link", { name: "Go Offline" })).toBeVisible();
  await expect(page.locator(".landing-bar .account")).toHaveCount(0);
  const name = page.getByLabel("Who are you?");
  await name.fill(`Ha${Date.now() % 100000}`);
  await name.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Connecting" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.className)).toBe("online-choice");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("button", { name: /^Play Online/ })).toBeFocused();
  await expect(page.locator(".landing-bar").getByRole("link", { name: "Go Offline" })).toBeVisible();
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("starting an online game offers a player not signed in the way to sign in", async ({ page }) => {
  await page.goto("/online/");
  await page.getByLabel("Who are you?").fill(`Nt${Date.now() % 100000}`);
  await page.getByRole("button", { name: "Play Online" }).click();
  await page.getByRole("button", { name: /^Start New Game/ }).waitFor();
  await expect(page.getByText("to play your games on any computer, under your name on the high scores.")).toBeVisible();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("tab", { name: "New Account" })).toBeVisible();
});

test("a long name fits on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/online/");
  await page.getByLabel("Who are you?").fill("W".repeat(31));
  await page.getByRole("button", { name: "Play Online" }).click();
  await page.getByRole("button", { name: /^Start New Game/ }).waitFor();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && !!document.querySelector(".landing") && document.querySelector(".landing")!.scrollWidth <= window.innerWidth)).toBe(true);
});

test("the landing page says when it can't reach the server, and offline still plays", async ({ page }) => {
  await online(page);
  await page.route(EMULATORS, (route) => route.abort());
  await page.goto("/online/");
  const name = `No${Date.now() % 100000}`;
  await page.getByLabel("Who are you?").fill(name);
  await page.getByRole("button", { name: "Play Online" }).click();
  await expect(page.getByRole("alert")).toContainText(/can't reach the server/i, { timeout: 15_000 });
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("link", { name: "Play Offline Instead" }).click();
  // the offline home keeps its own name, not one given online
  await page.getByLabel("Who are you?").fill(name);
  await page.getByRole("button", { name: /^Play Offline/ }).click();
  await page.getByRole("dialog", { name: "Choose your character" }).waitFor({ timeout: 15_000 });
});

test("a game plays on while its lines can't be sent, saying so, and they follow when they can", async ({ page }) => {
  await online(page);
  await page.route(/\/documents:commit/, (route) => route.abort());
  await untilPlaying(page, `Of${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 5);
  const notice = page.getByRole("status").filter({ hasText: "Not connected" });
  await expect(notice).toBeVisible({ timeout: 10_000 });
  const text = await quit(page);
  expect(text).toMatch(/ end over\n$/);
  expect(await stored(page, game)).toEqual([]);
  await page.unroute(/\/documents:commit/);
  await expectUploaded(page, game, text);
  await expect(notice).toHaveCount(0);
});

test("an offline game never reaches the server, and stays apart from an online one of the same name", async ({ page }) => {
  const name = `Ap${Date.now() % 100000}`;
  const reached: string[] = [];
  page.on("request", (r) => {
    if (EMULATORS.test(r.url())) reached.push(r.url());
  });
  await untilPlaying(page, name, "offline");
  await pass(page, 2);
  await page.waitForTimeout(1200);
  expect(reached).toEqual([]);

  await online(page);
  await page.goto(`/online/play/?name=${name}`);
  // a new character, not the offline game coming back
  await page.getByRole("dialog", { name: "Choose your character" }).waitFor({ timeout: 20_000 });
  expect(await gameId(page)).toBeTruthy();
});

test("an online game in another tab doesn't hold up an offline game coming back", async ({ page, context }) => {
  const name = `Lk${Date.now() % 100000}`;
  await untilPlaying(page, name, "offline");
  await pass(page, 2);
  await page.waitForTimeout(1200);
  await page.close();

  const onlineTab = await context.newPage();
  await online(onlineTab);
  await onlineTab.addInitScript(() => localStorage.removeItem("nethack-web.onlineName"));
  await untilPlaying(onlineTab, `${name}x`);

  const offline = await context.newPage();
  await offline.goto(`/offline/play/?name=${name}`);
  await offline.locator(".app[data-commanding]").waitFor({ timeout: 20_000 });
  await expect(offline.getByRole("dialog")).toHaveCount(0);
});

test("a finished online game is listed on the landing page, scored as it ended, and can be watched", async ({ page }) => {
  await online(page);
  const name = `Fi${Date.now() % 100000}`;
  await untilPlaying(page, name);
  const game = await gameId(page);
  await pass(page, 2);
  const { release } = await endGame(page);
  await release();
  // confirmed by the server, not just the game's own count
  await page.waitForURL(GAME_PAGE, { timeout: 60_000 });
  await expect.poll(async () => (await stored(page, game)).map((b) => b.lines).join("\n"), { timeout: 10_000 }).toMatch(/\d+ end over/);

  await page.goto("/online/");
  const row = page.locator(".your-games li", { hasText: name });
  await expect(row).toContainText(/\(Val-\w+\): quit, turn \d+/, { timeout: 20_000 });

  await row.getByRole("link").click();
  await expect(page.getByText(/Turn \d+ of \d+/)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".stats-title")).toContainText(name);
});

test("a game that isn't there says so", async ({ page }) => {
  await online(page);
  await page.goto(`/online/watch/?game=${crypto.randomUUID()}`);
  await expect(page.getByText("There's no game at this link.")).toBeVisible({ timeout: 20_000 });
});

test("a game watched before its player's first lines are saved plays once they are", async ({ page, browser, baseURL }) => {
  await online(page);
  await untilPlaying(page, `Ne${Date.now() % 100000}`);
  const game = await gameId(page);
  const watcher = await (await browser.newContext({ baseURL })).newPage();
  // as the server answers before any line is written
  await watcher.route(`**/v1/games/${game}/recording.txt`, async (route) => {
    const { uid } = JSON.parse((await (await route.fetch()).text()).split("\n")[0]!) as { uid: string };
    await route.fulfill({ contentType: "text/plain", body: `${JSON.stringify({ game, uid })}\n` });
  });
  await watcher.goto(`/online/watch/?game=${game}`);
  await pass(page, 3);
  await expect(watcher.locator(".replay-turn")).toHaveText(/^Turn [1-9]\d* of /, { timeout: 30_000 });
});

test("a game still being played can be watched by anyone, its moves coming in as they're made", async ({ page, browser, baseURL }) => {
  await online(page);
  await untilPlaying(page, `Li${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 3);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 20_000 }).toBeGreaterThan(0);

  const watcher = await (await browser.newContext({ baseURL })).newPage();
  await watcher.goto(`/online/watch/?game=${game}`);
  const turn = watcher.locator(".replay-turn");
  const caughtUp = async () => Number(/^Turn (\d+) of \1$/.exec(await turn.innerText())?.[1] ?? 0);
  await expect.poll(caughtUp, { timeout: 30_000 }).toBeGreaterThan(0);
  const before = await caughtUp();
  await pass(page, 10);
  await expect.poll(caughtUp, { timeout: 30_000 }).toBeGreaterThanOrEqual(before + 10);
});

/** Opens the sign-in dialog from the landing bar, on the tab asked for. */
async function openSignIn(page: Page, tab: "New Account" | "Sign In") {
  await page.locator(".landing-bar .account").click();
  await page.getByRole("tab", { name: tab }).click();
}

/**
 * Through the Auth emulator's stand-in for Google's sign-in page: makes a new account of the player here, or signs in
 * to one used before.
 */
async function signInWithGoogle(page: Page, email: string, used = false) {
  await openSignIn(page, used ? "Sign In" : "New Account");
  await page.getByRole("button", { name: used ? "Sign In with Google" : "Create Account with Google" }).click();
  await googlePage(page, email, used);
}

async function googlePage(page: Page, email: string, used: boolean) {
  await page.waitForURL(/\/emulator\/auth\/handler/);
  // the widget wires its buttons up only once it has loaded
  await page.waitForLoadState();
  if (used) {
    await page.getByText(email).click();
  } else {
    await page.getByRole("button", { name: /add new account/i }).click();
    await page.getByLabel(/email/i).fill(email);
    await page.getByRole("button", { name: /sign in with google/i }).click();
  }
  await page.waitForURL((url) => url.port === "5199");
}

test("backing out of Google's sign-in comes back ready to try again", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nethack-web.lastMode", "online"));
  await page.goto("/online/");
  await openSignIn(page, "New Account");
  await page.getByRole("button", { name: "Create Account with Google" }).click();
  await page.waitForURL(/\/emulator\/auth\/handler/);
  await page.goBack();
  await expect(page.locator(".landing-bar .account")).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("signing in keeps the anonymous player's games, and the name they chose", async ({ page }) => {
  await online(page);
  const name = `Si${Date.now() % 100000}`;
  await untilPlaying(page, name);
  const game = await gameId(page);
  await pass(page, 2);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1200);

  await page.goto("/online/");
  await signInWithGoogle(page, `${crypto.randomUUID()}@example.com`);
  await expect(page.locator(".landing-bar .account")).toHaveText("Signed In");
  await expect(page.locator(".start-sub")).not.toContainText("Sign in");
  const handle = `Hd${crypto.randomUUID().slice(0, 8).replaceAll("-", "")}`;
  await page.getByLabel("Handle").fill(handle);
  await page.getByRole("button", { name: "Request Handle" }).click();
  await expect(page.locator(".landing-bar .account")).toHaveText(handle);
  await expect(page.getByLabel("Handle")).toHaveCount(0);

  // the same uid, so the game played before signing in is still there to go back to
  await expect(page.locator(".start-card button").first()).toHaveText(continueText(name));
  // a name was kept from before, so it stays the player's choice
  await page.getByRole("button", { name: "Change Name" }).click();
  await expect(page.getByLabel("Who are you?")).toHaveValue(name);

  await page.getByRole("button", { name: "Play Online" }).click();
  await page.getByRole("button", { name: /^Start New Game/ }).waitFor();
  await expect(page.getByText(/Until you sign in/)).toHaveCount(0);
});

/** The link in the Auth emulator's latest verification email to `email`. */
async function verificationLink(email: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(async () => {
      const { oobCodes } = (await (await fetch("http://127.0.0.1:9299/emulator/v1/projects/demo-nethack/oobCodes")).json()) as {
        oobCodes: { email: string; requestType: string; oobLink: string }[];
      };
      link = oobCodes.filter((c) => c.email === email && c.requestType === "VERIFY_EMAIL").at(-1)?.oobLink;
      return link;
    })
    .toBeTruthy();
  return link!;
}

/** Plays a little as an anonymous player and comes home, returning the name played as. */
async function playAnonymously(page: Page): Promise<string> {
  await online(page);
  const name = `Si${Date.now() % 100000}`;
  await untilPlaying(page, name);
  const game = await gameId(page);
  await pass(page, 2);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1200);
  return name;
}

/** Makes a password account of the player here, who is left waiting to verify its address. */
async function createPasswordAccount(page: Page, email: string) {
  await openSignIn(page, "New Account");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct horse");
  await page.getByRole("button", { name: "Create Account", exact: true }).click();
  await expect(page.getByText(`Open the link sent to ${email}. You're signed in here as soon as you have.`)).toBeVisible({ timeout: 20_000 });
}

test("a password account keeps the anonymous player's games, and counts once its email is verified", async ({ page }) => {
  const name = await playAnonymously(page);
  const email = `${crypto.randomUUID()}@example.com`;
  await page.goto("/online/");
  // a player with games here starts on the tab that keeps them
  await page.locator(".landing-bar .account").click();
  await expect(page.getByRole("tab", { name: "New Account" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("dialog")).toContainText("Your game comes with you.");
  await page.getByRole("tab", { name: "Sign In" }).click();
  await expect(page.getByRole("dialog")).toContainText("Signing in swaps your game here for that account's. New Account keeps it.");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await createPasswordAccount(page, email);
  await expect(page.locator(".landing-bar .account")).toHaveText("Verify Email…");
  await expect(page.getByLabel("Handle")).toHaveCount(0);

  expect((await fetch(await verificationLink(email))).ok).toBe(true);
  // coming back to the page, from the email, finds the address verified
  await Promise.all([page.waitForEvent("load"), page.evaluate(() => dispatchEvent(new Event("focus")))]);
  await expect(page.locator(".landing-bar .account")).toHaveText("Signed In", { timeout: 20_000 });
  await expect(page.getByLabel("Handle")).toBeVisible();
  await expect(page.getByRole("button", { name: `Continue Online as ${name}` })).toBeVisible();

  // signing in again with the password comes back to the same account
  await page.locator(".landing-bar .account").click();
  await Promise.all([page.waitForEvent("load"), page.getByRole("menuitem", { name: "Sign Out" }).click()]);
  await openSignIn(page, "Sign In");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct horse");
  await page.getByRole("dialog").getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page.locator(".landing-bar .account")).toHaveText("Signed In", { timeout: 20_000 });
  await expect(page.getByRole("button", { name: `Continue Online as ${name}` })).toBeVisible();
});

test("another email in place of one waiting to be verified keeps the games", async ({ page }) => {
  const name = await playAnonymously(page);
  await page.goto("/online/");
  await createPasswordAccount(page, `${crypto.randomUUID()}@example.com`);
  await page.getByRole("button", { name: "Use Another Email" }).click();
  await expect(page.getByRole("tab", { name: "New Account" })).toBeVisible();
  await expect(page.locator(".landing-bar .account")).toHaveText("Sign In");
  await page.getByRole("button", { name: "Create Account with Google" }).click();
  await googlePage(page, `${crypto.randomUUID()}@example.com`, false);
  await expect(page.locator(".landing-bar .account")).toHaveText("Signed In", { timeout: 20_000 });
  await expect(page.getByRole("button", { name: `Continue Online as ${name}` })).toBeVisible();
});

test("another email after signing in to an unverified account signs out, leaving that account as it was", async ({ browser }) => {
  const email = `${crypto.randomUUID()}@example.com`;
  const first = await browser.newContext();
  const page = await first.newPage();
  await online(page);
  await page.goto("/online/");
  await createPasswordAccount(page, email);
  await first.close();

  const second = await browser.newContext();
  const other = await second.newPage();
  await online(other);
  await other.goto("/online/");
  const signIn = async () => {
    await openSignIn(other, "Sign In");
    await other.getByLabel("Email").fill(email);
    await other.getByLabel("Password", { exact: true }).fill("correct horse");
    await other.getByRole("dialog").getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(other.getByText(`Open the link sent to ${email}.`, { exact: false })).toBeVisible({ timeout: 20_000 });
  };
  await signIn();
  await Promise.all([other.waitForEvent("load"), other.getByRole("button", { name: "Use Another Email" }).click()]);
  await expect(other.locator(".landing-bar .account")).toHaveText("Sign In");
  // the account still signs in with its password
  await signIn();
  await second.close();
});

test("a new account for an email that has one changes nothing, and a wrong password doesn't sign in", async ({ browser }) => {
  const email = `${crypto.randomUUID()}@example.com`;
  const first = await browser.newContext();
  const page = await first.newPage();
  await online(page);
  await page.goto("/online/");
  await createPasswordAccount(page, email);
  await first.close();

  const second = await browser.newContext();
  const other = await second.newPage();
  const name = await playAnonymously(other);
  await other.goto("/online/");
  await openSignIn(other, "New Account");
  await other.getByLabel("Email").fill(email);
  await other.getByLabel("Password", { exact: true }).fill("correct horse");
  await other.getByRole("button", { name: "Create Account", exact: true }).click();
  await expect(other.getByRole("alert")).toHaveText("There's already an account for that email. Sign In Instead");
  await expect(other.locator(".landing-bar .account")).toHaveText("Sign In");
  await other.getByRole("button", { name: "Sign In Instead" }).click();
  await expect(other.getByRole("tab", { name: "Sign In" })).toHaveAttribute("aria-selected", "true");
  await expect(other.getByLabel("Email")).toHaveValue(email);

  await other.getByLabel("Password", { exact: true }).fill("wrong horse");
  await other.getByRole("dialog").getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(other.getByRole("alert")).toHaveText("Wrong email or password. If you made your account with Google, use Sign In with Google.");
  await other.keyboard.press("Escape");
  await expect(other.getByRole("button", { name: `Continue Online as ${name}` })).toBeVisible();
  await second.close();
});

test("a password reset is sent without saying whether the email has an account", async ({ page }) => {
  await online(page);
  await page.goto("/online/");
  await openSignIn(page, "Sign In");
  await page.getByRole("button", { name: "Reset Password" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter your email, then choose Reset Password.");
  const email = `${crypto.randomUUID()}@example.com`;
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Reset Password" }).click();
  await expect(page.getByRole("status")).toHaveText(`If ${email} has an account, an email to set a new password is on its way.`);
});

test("a Google account that already has an account is left alone, then signed in to without going back to Google", async ({ browser }) => {
  const email = `${crypto.randomUUID()}@example.com`;
  const first = await browser.newContext();
  const page = await first.newPage();
  await online(page);
  await page.goto("/online/");
  await signInWithGoogle(page, email);
  await expect(page.locator(".landing-bar .account")).toHaveText("Signed In", { timeout: 20_000 });
  await first.close();

  const second = await browser.newContext();
  const other = await second.newPage();
  await playAnonymously(other);
  await other.goto("/online/");
  await openSignIn(other, "New Account");
  await other.getByRole("button", { name: "Create Account with Google" }).click();
  await googlePage(other, email, true);
  await expect(other.getByRole("alert")).toHaveText("There's already an account for that Google account. Sign In Instead", { timeout: 20_000 });
  await expect(other.locator(".landing-bar .account")).toHaveText("Sign In");
  await other.getByRole("button", { name: "Sign In Instead" }).click();
  await Promise.all([other.waitForEvent("load"), other.getByRole("button", { name: "Sign In with Google" }).click()]);
  expect(new URL(other.url()).port).toBe("5199");
  await expect(other.locator(".landing-bar .account")).toHaveText("Signed In", { timeout: 20_000 });
  await second.close();
});

/**
 * This month's high scores as given to the game page, and the least score its note is due at: a fresh game's 0, unless
 * a test asks for the real minimum.
 */
async function noteBoard(page: Page, points: number[], from: number | null = 0) {
  await page.addInitScript((from) => (from === null ? localStorage.removeItem("nethack.signInNoteFrom") : localStorage.setItem("nethack.signInNoteFrom", String(from))), from);
  await page.route("**/v1/leaderboard/month.json", (route) =>
    route.fulfill({ json: { entries: points.map((p, i) => ({ player: `p${i}`, handle: null, result: { points: p, name: "x", death: "died", turns: 1 } })) } }),
  );
}

const note = (page: Page) => page.getByRole("region", { name: "Your place on the high scores" });
/** Settles once the game page has what its note goes by: the player's profile and this month's high scores. */
const noteInputs = (page: Page) => {
  const onGamePage = (r: Response) => new URL(r.frame().url()).pathname.startsWith("/online/play");
  return Promise.all([
    page.waitForResponse((r) => onGamePage(r) && r.url().includes("/v1/leaderboard/month.json")),
    page.waitForResponse((r) => onGamePage(r) && /\/user$/.test(r.url()) && (r.request().postData() ?? "").includes('"profile"')),
  ]);
};
const turn = (page: Page) => page.locator(".stat").filter({ has: page.locator(".stat-label").getByText("T", { exact: true }) });

test("a game that would make this month's high scores offers an anonymous player an account, and Not Now puts it away for that game", async ({ page }) => {
  await online(page);
  await noteBoard(page, [5000, 4000]);
  await untilPlaying(page, `Nt${Date.now() % 100000}`);
  await expect(note(page)).toContainText("This game would be 3rd on this month's high scores, as Anonymous. Make an account to put your handle on it.");
  // it takes no keys: the game goes on beneath it
  const before = await turn(page).innerText();
  await pass(page, 2);
  await expect(turn(page)).not.toHaveText(before);
  await expect(note(page)).toBeVisible();

  await note(page).getByRole("button", { name: "Not Now" }).click();
  await expect(note(page)).toHaveCount(0);
  const game = await gameId(page);
  await expect.poll(async () => (await stored(page, game)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1200);
  const inputs = noteInputs(page);
  await page.reload();
  await page.locator(".stats-title").waitFor({ timeout: 15_000 });
  await afterPrompts(page);
  await inputs;
  await pass(page, 1);
  await expect(note(page)).toHaveCount(0);
});

test("the note waits for a score in this month's top 10", async ({ page }) => {
  await online(page);
  // ten games ahead of it
  await noteBoard(page, Array.from({ length: 10 }, () => 5000));
  const inputs = noteInputs(page);
  await untilPlaying(page, `Nf${Date.now() % 100000}`);
  await inputs;
  await pass(page, 2);
  await expect(note(page)).toHaveCount(0);
});

test("the note waits for 1,000 points, however short this month's list", async ({ page }) => {
  await online(page);
  await noteBoard(page, [], null);
  const inputs = noteInputs(page);
  await untilPlaying(page, `Ng${Date.now() % 100000}`);
  await inputs;
  await pass(page, 2);
  await expect(note(page)).toHaveCount(0);
});

test("an offline game never shows the note", async ({ page }) => {
  await noteBoard(page, []);
  await untilPlaying(page, `No${Date.now() % 100000}`, "offline");
  await pass(page, 2);
  await expect(note(page)).toHaveCount(0);
});

test("an account made from the note with a password keeps the game, which takes the handle once the email is verified", async ({ page }) => {
  await online(page);
  await noteBoard(page, []);
  const name = `Ne${Date.now() % 100000}`;
  await untilPlaying(page, name);
  const game = await gameId(page);
  await note(page).getByRole("button", { name: "Make an Account…" }).click();
  const dialog = page.getByRole("dialog");
  // signing in to another account would leave this game behind
  await expect(dialog.getByRole("tab")).toHaveCount(0);
  await expect(dialog).toContainText("Already have an account? Sign in to it after this game.");
  // Escape and typing here are the dialog's, not the game's
  const before = await turn(page).innerText();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await note(page).getByRole("button", { name: "Make an Account…" }).click();
  // typed key by key, starting with keys that would spend a turn if they reached the game
  const email = `ss${crypto.randomUUID()}@example.com`;
  await page.getByLabel("Email").pressSequentially(email);
  await page.getByLabel("Password", { exact: true }).pressSequentially("ssss horse");
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await page.getByRole("button", { name: "Create Account", exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 20_000 });
  await expect(note(page)).toContainText(`This game would be 1st on this month's high scores, as Anonymous until you verify your email. Open the link sent to ${email}.`);
  expect(await turn(page).innerText()).toBe(before);
  await note(page).getByRole("button", { name: "Send Again" }).click();
  await expect(note(page)).toContainText("Sent again.");

  expect((await fetch(await verificationLink(email))).ok).toBe(true);
  // coming back to the game, from the email
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await expect(note(page).getByLabel(/Choose a handle/)).toBeVisible({ timeout: 20_000 });
  const handle = `Ss${crypto.randomUUID().slice(0, 8).replaceAll("-", "")}`;
  await note(page).getByLabel(/Choose a handle/).click();
  await page.keyboard.type(handle);
  await expect(note(page).getByLabel(/Choose a handle/)).toHaveValue(handle);
  expect(await turn(page).innerText()).toBe(before);
  await note(page).getByRole("button", { name: "Request Handle" }).click();
  await expect(note(page)).toContainText(`This game is under your handle, ${handle}.`, { timeout: 20_000 });
  await note(page).getByRole("button", { name: "OK" }).click();
  await expect(note(page)).toHaveCount(0);
  expect(await gameId(page)).toBe(game);

  // signed in now, so the next game has no note
  await page.goto("/online/");
  await expect(page.locator(".landing-bar .account")).toHaveText(handle, { timeout: 20_000 });
  await untilPlaying(page, `Nz${Date.now() % 100000}`);
  await pass(page, 2);
  await expect(note(page)).toHaveCount(0);
});

test("an account made from the note with Google comes back to the same game, to choose a handle", async ({ page }) => {
  await online(page);
  await noteBoard(page, []);
  await untilPlaying(page, `Ng${Date.now() % 100000}`);
  const game = await gameId(page);
  await pass(page, 2);
  await note(page).getByRole("button", { name: "Make an Account…" }).click();
  await page.getByRole("button", { name: "Create Account with Google" }).click();
  await googlePage(page, `${crypto.randomUUID()}@example.com`, false);
  await afterPrompts(page);
  expect(await gameId(page)).toBe(game);
  await expect(note(page).getByLabel(/Choose a handle/)).toBeVisible({ timeout: 20_000 });
  const handle = `Hg${crypto.randomUUID().slice(0, 8).replaceAll("-", "")}`;
  await note(page).getByLabel(/Choose a handle/).fill(handle);
  await note(page).getByRole("button", { name: "Request Handle" }).click();
  await expect(note(page)).toContainText(`This game is under your handle, ${handle}.`, { timeout: 20_000 });
});

test("a Google account that already has an account leaves the note's player anonymous, to sign in after the game", async ({ browser }) => {
  const email = `${crypto.randomUUID()}@example.com`;
  const first = await browser.newContext();
  const owner = await first.newPage();
  await online(owner);
  await owner.goto("/online/");
  await signInWithGoogle(owner, email);
  await expect(owner.locator(".landing-bar .account")).toHaveText("Signed In", { timeout: 20_000 });
  await first.close();

  const second = await browser.newContext();
  const page = await second.newPage();
  await online(page);
  await noteBoard(page, []);
  await untilPlaying(page, `Nt${Date.now() % 100000}`);
  const game = await gameId(page);
  await note(page).getByRole("button", { name: "Make an Account…" }).click();
  await page.getByRole("button", { name: "Create Account with Google" }).click();
  await googlePage(page, email, true);
  await afterPrompts(page);
  expect(await gameId(page)).toBe(game);
  await expect(note(page)).toContainText(
    "There's already an account for that Google account. Sign in to it after this game. This game would be 1st on this month's high scores, as Anonymous. Make an account to put your handle on it.",
    { timeout: 20_000 },
  );
  await second.close();
});

test("a signed-in player without a handle is asked for one, to take this game off Anonymous", async ({ page }) => {
  await online(page);
  await noteBoard(page, [5000]);
  await page.goto("/online/");
  await signInWithGoogle(page, `${crypto.randomUUID()}@example.com`);
  await expect(page.locator(".landing-bar .account")).toHaveText("Signed In", { timeout: 20_000 });
  await untilPlaying(page, `Nh${Date.now() % 100000}`);
  await expect(note(page).getByLabel("This game would be 2nd on this month's high scores, as Anonymous. Choose a handle to put on it, and on all your games.")).toBeVisible({ timeout: 20_000 });
  await expect(note(page).getByRole("button", { name: "Make an Account…" })).toHaveCount(0);
  const handle = `Hh${crypto.randomUUID().slice(0, 8).replaceAll("-", "")}`;
  await note(page).getByLabel(/Choose a handle/).fill(handle);
  await note(page).getByRole("button", { name: "Request Handle" }).click();
  await expect(note(page)).toContainText(`This game is under your handle, ${handle}.`, { timeout: 20_000 });
});

test("a player whose email isn't verified yet is asked to verify it, not to make an account", async ({ page }) => {
  await online(page);
  await noteBoard(page, []);
  await page.goto("/online/");
  const email = `${crypto.randomUUID()}@example.com`;
  await createPasswordAccount(page, email);
  await page.keyboard.press("Escape");
  await untilPlaying(page, `Nv${Date.now() % 100000}`);
  await expect(note(page)).toContainText(`as Anonymous until you verify your email. Open the link sent to ${email}.`, { timeout: 20_000 });
  await expect(note(page).getByRole("button", { name: "Make an Account…" })).toHaveCount(0);
});

test("an anonymous player's scored game offers to sign in, on its page and at home", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `Ag${Date.now() % 100000}`);
  await pass(page, 2);
  await (await endGame(page)).release();
  await page.waitForURL(GAME_PAGE, { timeout: 60_000 });
  // the stand-in for the game's page has no link, so this follows where the real one's sign-in goes
  const { signIn } = JSON.parse((await page.evaluate(() => sessionStorage.getItem("nethack.justFinished")))!) as { signIn: string };
  await page.goto(signIn);
  await expect(page.getByRole("tab", { name: "New Account" })).toHaveAttribute("aria-selected", "true", { timeout: 20_000 });
  await expect(page.getByRole("dialog")).toContainText("Your game comes with you.");
  await expect.poll(() => new URL(page.url()).searchParams.has("signin")).toBe(false);
  await page.keyboard.press("Escape");
  const last = page.locator("section", { has: page.getByRole("heading", { name: "Your last game" }) });
  await expect(last).toContainText("It's public as Anonymous.", { timeout: 20_000 });
});

test("a handle someone else has is refused, and another can be chosen", async ({ browser }) => {
  const handle = `Tk${crypto.randomUUID().slice(0, 8).replaceAll("-", "")}`;
  for (const outcome of ["granted", "taken"] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem("nethack-web.lastMode", "online"));
    await page.goto("/online/");
    await signInWithGoogle(page, `${crypto.randomUUID()}@example.com`);
    await page.getByLabel("Handle").fill(handle);
    await page.getByRole("button", { name: "Request Handle" }).click();
    if (outcome === "granted") {
      await expect(page.locator(".landing-bar .account")).toHaveText(handle);
      // with no name of their own yet, the handle is theirs
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Hello ${handle}, welcome to NetHack!`);
      await expect(page.getByLabel("Who are you?")).toHaveCount(0);
    } else {
      await expect(page.getByRole("alert")).toHaveText(`${handle} is taken. Choose another.`);
      await page.getByLabel("Handle").fill(`${handle}b`);
      await page.getByRole("button", { name: "Request Handle" }).click();
      await expect(page.locator(".landing-bar .account")).toHaveText(`${handle}b`);
    }
    await context.close();
  }
});

test("signing out comes home as a new player, and signing in again brings the account back", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nethack-web.lastMode", "online"));
  await page.goto("/online/");
  const email = `${crypto.randomUUID()}@example.com`;
  await signInWithGoogle(page, email);
  const handle = `So${crypto.randomUUID().slice(0, 8).replaceAll("-", "")}`;
  await page.getByLabel("Handle").fill(handle);
  await page.getByRole("button", { name: "Request Handle" }).click();
  const account = page.locator(".landing-bar .account");
  await expect(account).toHaveText(handle);

  // a reload shows them at once, before the server has said who they are, but nothing to play or greet by until it has
  await page.route(/\/europe-west1\/user$/, () => {});
  await page.evaluate(() => localStorage.setItem("nethack-web.onlineName", "Early"));
  await page.reload();
  await expect(account).toHaveText(handle);
  const loading = page.locator(".start-card").getByRole("status");
  await expect(loading).toHaveText("Loading…");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome to NetHack!");
  await expect(page.getByLabel("Who are you?")).toHaveCount(0);
  await expect(page.locator(".start-buttons")).toHaveCount(0);
  // Enter with nothing focused waits too, rather than starting a game
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "New game" })).toHaveCount(0);
  await expect(loading).toHaveText("Loading…");
  await page.evaluate(() => localStorage.removeItem("nethack-web.onlineName"));
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Hello ${handle}, welcome to NetHack!`);

  await account.click();
  await expect(page.locator(".account-who")).toContainText(email);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem", { name: "Sign Out" })).toHaveCount(0);
  await expect(account).toBeFocused();

  await page.evaluate(() => {
    localStorage.setItem("nethack-web.onlineName", "Sofia");
    localStorage.setItem("nethack-web.name", "Offy");
  });
  await account.click();
  await Promise.all([page.waitForEvent("load"), page.getByRole("menuitem", { name: "Sign Out" }).click()]);
  // the next player here is someone new, so not greeted by the last one's name
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome to NetHack!");
  // the offline home's name is its own
  expect(await page.evaluate(() => localStorage.getItem("nethack-web.name"))).toBe("Offy");
  await expect(page.getByRole("status")).toHaveText("You're signed out. Your games and handle are kept for when you sign in again.");
  await expect(page.locator(".landing-bar .account")).toHaveText("Sign In");
  await expect.poll(() => new URL(page.url()).searchParams.has("signedout")).toBe(false);
  await page.route(/\/europe-west1\/user$/, () => {});
  await page.reload();
  await expect(page.locator(".landing-bar .account")).toHaveText("Sign In");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.reload();

  await signInWithGoogle(page, email, true);
  await expect(account).toHaveText(handle);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Hello ${handle}, welcome to NetHack!`);
});

test("signing in to an account that's already someone's shows that account's finished games, not this browser's", async ({ page }) => {
  await online(page);
  const email = `${crypto.randomUUID()}@example.com`;
  await page.goto("/online/");
  await signInWithGoogle(page, email);
  await expect(page.locator(".landing-bar .account")).toHaveText("Signed In", { timeout: 20_000 });
  await page.locator(".landing-bar .account").click();
  await Promise.all([page.waitForEvent("load"), page.getByRole("menuitem", { name: "Sign Out" }).click()]);

  // a new anonymous player, who finishes a game of their own
  const name = `An${Date.now() % 100000}`;
  await untilPlaying(page, name);
  const game = await gameId(page);
  await quit(page);
  await expect.poll(async () => (await stored(page, game)).map((b) => b.lines).join("\n"), { timeout: 10_000 }).toMatch(/\d+ end over/);
  await page.goto("/online/");
  const theirs = page.locator(".your-games li", { hasText: name });
  await expect(theirs).toBeVisible({ timeout: 20_000 });

  // not even for a moment, as this browser's last copy of its games
  await page.addInitScript((name) => {
    new MutationObserver(() => {
      if ([...document.querySelectorAll(".your-games li")].some((li) => li.textContent?.includes(name))) sessionStorage.setItem("sawTheirs", "1");
    }).observe(document, { subtree: true, childList: true });
  }, name);
  await signInWithGoogle(page, email, true);
  await expect(page.locator(".landing-bar .account")).toHaveText("Signed In", { timeout: 20_000 });
  await page.waitForTimeout(2000);
  await expect(theirs).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("sawTheirs"))).toBeNull();
});

test("the leaderboard ranks a game under its player's handle, never the character's name", async ({ page }) => {
  await online(page);
  const name = `Lb${Date.now() % 100000}`;
  await untilPlaying(page, name);
  const game = await gameId(page);
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.serverUid)).toBeTruthy();
  const uid = await page.evaluate(() => document.documentElement.dataset.serverUid!);

  await page.goto("/online/");
  await signInWithGoogle(page, `${crypto.randomUUID()}@example.com`);
  const handle = `Lb${crypto.randomUUID().slice(0, 8).replaceAll("-", "")}`;
  await page.getByLabel("Handle").fill(handle);
  await page.getByRole("button", { name: "Request Handle" }).click();
  await expect(page.locator(".landing-bar .account")).toHaveText(handle);

  // far above any real score, so it leads whatever else the emulator holds; the validator would write it from a replay
  const points = 2e12 + Math.floor(Math.random() * 1e9);
  const result = (fields: object) =>
    page.request.patch(`${FIRESTORE}/v1/projects/demo-nethack/databases/(default)/documents/users/${uid}/games/${game}?updateMask.fieldPaths=projection.result`, {
      headers: { Authorization: "Bearer owner" },
      data: { fields },
    });
  const text = (value: string) => ({ stringValue: value });
  await result({ projection: { mapValue: { fields: { result: { mapValue: { fields: { points: { integerValue: String(points) }, role: text("Val"), race: text("Hum"), death: text("ascended"), name: text(name), game: text(game), endedAt: text(new Date().toISOString()), ruleset: text("nethack-5.0.0") } } } } } } });
  try {
    await page.reload();
    const first = page.locator(".leaderboard li").first();
    await expect(first).toContainText(points.toLocaleString(), { timeout: 20_000 });
    await expect(first).toContainText(`${handle} (Val-Hum): ascended`);
    await expect(first).toContainText("(yours)");
    await expect(first).not.toContainText(name);
    // each row opens its game's share page, and its handle the player's profile
    await expect(first.getByRole("link", { name: /ascended/ })).toHaveAttribute("href", `/g/${Buffer.from(game.replaceAll("-", ""), "hex").toString("base64url")}`);
    await expect(first.getByRole("link", { name: handle, exact: true })).toHaveAttribute("href", `/online/players/${handle}/`);
    // the whole list is a page of its own, reached in place, with the player's own games marked by their handle
    await page.getByRole("link", { name: "All High Scores" }).click();
    await expect(page).toHaveURL(/\/online\/scores\/$/);
    const top = page.locator(".scores tbody tr").first();
    await expect(top).toContainText(points.toLocaleString());
    await expect(top).toContainText(`${handle} (you)`);
    await expect(top).not.toContainText(name);
    // and the player's profile, from their handle, with the game on it
    await top.getByRole("link", { name: handle, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/online/players/${handle}/$`));
    await expect(page.getByRole("heading", { level: 1 })).toContainText(`${handle} (you)`);
    await expect(page.locator(".summary")).toContainText("Ascensions");
    await expect(page.locator(".scores tbody tr").first()).toContainText(points.toLocaleString());
    await expect(page.locator("main")).not.toContainText(name);
  } finally {
    await result({});
  }
});

test("the landing page lists every online game in progress, latest first, once there's more than the one to continue", async ({ page }) => {
  await online(page);
  await page.addInitScript(() => {
    localStorage.setItem("nethack-web.lastMode", "online");
    localStorage.setItem("nethack-web.onlineName", "Someone");
  });
  const game = (n: number, name: string) => ({ game: `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${`${n}`.repeat(12)}`, name, startedAt: Date.UTC(2026, 10, n), lastPlayedAt: Date.UTC(2026, 10, n, 12) });
  let games = [game(1, "Older")];
  await page.route(/\/europe-west1\/user$/, async (route) => {
    if ((route.request().postDataJSON() as { data?: { method?: string } }).data?.method !== "listGames") return route.fallback();
    await route.fulfill({ json: { result: { games } } });
  });
  const heading = page.getByRole("heading", { name: "Your games in progress" });
  await page.goto("/online/");
  await expect(page.locator(".start-card button").first()).toHaveText(continueText("Older"));
  await expect(heading).toHaveCount(0);

  games = [game(1, "Older"), game(3, "Latest"), game(2, "Middle")];
  await page.goto("/online/");
  await expect(page.locator(".start-card button").first()).toHaveText(continueText("Latest"));
  const links = page.locator("section", { has: heading }).getByRole("link");
  await expect(page.locator("section", { has: heading }).getByRole("listitem").locator("strong")).toHaveText(["Latest", "Middle", "Older"]);
  await expect(links).toHaveText(["Continue", "Continue", "Continue"]);
  await expect(links.first()).toHaveAttribute("href", new RegExp(`[?&]game=${games[1]!.game}`));
});

test("the landing page shows the player's latest achievements once they've earned one, and all of them under their headings", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `Ac${Date.now() % 100000}`);
  const earnedAt = Date.UTC(2026, 10, 1);
  const mines = { id: "entered-mines", name: "Into the Mines", description: "Entered the Gnomish Mines", group: "The Dungeon" };
  const ascended = { id: "ascended", name: "Ascended", description: "Ascended to demigodhood", group: "The Amulet" };
  let achievements: object[] = [mines, { hidden: true }, ascended];
  await page.route(/\/europe-west1\/user$/, async (route) => {
    if ((route.request().postDataJSON() as { data?: { method?: string } }).data?.method !== "achievements") return route.fallback();
    await route.fulfill({ json: { result: { achievements } } });
  });
  const heading = page.getByRole("heading", { name: /Your achievements/ });
  const answered = page.waitForResponse((r) => /\/europe-west1\/user$/.test(r.url()) && (r.request().postDataJSON() as { data?: { method?: string } }).data?.method === "achievements");
  await page.goto("/online/");
  await answered;
  await page.waitForTimeout(200);
  await expect(heading).toHaveCount(0);

  const game = "11111111-1111-4111-8111-111111111111";
  achievements = [{ ...mines, earned: { at: earnedAt, game, turn: 1234 } }, { hidden: true }, ascended];
  await page.goto("/online/");
  const panel = page.locator("section", { has: heading });
  await expect(heading).toHaveText("Your achievements 1 of 3 earned");
  const date = await page.evaluate((at) => `${new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" })}, turn ${(1234).toLocaleString()}`, earnedAt);
  await expect(panel.getByRole("listitem")).toHaveText([`Into the MinesEntered the Gnomish Mines${date} · Watch`]);
  await expect(panel.getByRole("link", { name: "Watch the game that earned Into the Mines" })).toHaveAttribute("href", new RegExp(`[?&]game=${game}`));

  const all = panel.getByRole("button", { name: "See All Achievements" });
  await all.click();
  const dialog = page.getByRole("dialog", { name: "Your achievements" });
  await expect(dialog.getByRole("heading")).toHaveText(["The Dungeon 1 of 1 earned", "The Amulet 0 of 1 earned"]);
  await expect(dialog.getByRole("listitem")).toHaveText([`Into the MinesEntered the Gnomish Mines${date} · Watch`, "AscendedAscended to demigodhoodNot yet"]);
  await expect(dialog.getByText("1 more is hidden until you earn it.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(all).toBeFocused();
});

test("the core's own high-score list isn't shown online, and the game still scores", async ({ page }) => {
  await online(page);
  await untilPlaying(page, `Hs${Date.now() % 100000}`);
  await pass(page, 3);
  await page.keyboard.press("#");
  await page.keyboard.type("quit");
  await page.keyboard.press("Enter");
  await page.keyboard.press("y");
  const dialog = page.getByRole("dialog");
  const over = page.getByRole("dialog", { name: "The game is over" });
  const seen: string[] = [];
  // a quick score takes the game to its page, and can do so before the end screen is seen
  const left = page.waitForURL(GAME_PAGE, { waitUntil: "commit", timeout: 60_000 });
  const gone = () => GAME_PAGE.test(page.url());
  for (;;) {
    await Promise.race([dialog.first().waitFor(), left]);
    if (gone() || (await over.isVisible())) break;
    const shown = await dialog.innerText();
    seen.push(shown);
    await page.keyboard.press("n");
    await page.waitForFunction((shown) => document.querySelector<HTMLElement>('[role="dialog"]')?.innerText !== shown, shown, { polling: "raf" });
  }
  expect(seen.some((s) => /You quit in/.test(s))).toBe(true);
  expect(seen.some((s) => /Points +Name/.test(s))).toBe(false);
  // the server's replay reaches the end, so the list was answered in the recording
  await left;
});
