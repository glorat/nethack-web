import { readFileSync } from "node:fs";
import { type BrowserContext, expect, test, type Page } from "@playwright/test";
import { OUTDATED } from "../../src/online/compat";
import { cors, fakeAppCheck, fakeServer } from "./fake-server";

const SITE = "http://127.0.0.1:5197/";
// as often as a landing page looks to move to a waiting version
const CHECK_MS = 3000;

/** Runs a landing page's look at whether to move to a new version, which should hold off. */
async function holdsOff(page: Page) {
  const checks = () => page.evaluate(() => Number(document.documentElement.dataset.updateChecks ?? 0));
  const before = await checks();
  await expect
    .poll(async () => {
      await page.clock.runFor(CHECK_MS);
      return checks();
    })
    .toBeGreaterThan(before);
  await expect(page.locator("html[data-update-asked]")).toHaveCount(0);
}

// the reload these tests wait for can land in the middle of a look, which then just looks again
const cacheNames = (page: Page) => page.evaluate(() => caches.keys()).catch(() => null);
const waiting = (page: Page) => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => !!r?.waiting)).catch(() => null);

/** A core's files, by their addresses in the build. */
const coreFiles = (ruleset: string) => (JSON.parse(/const CORE_FILES = (\[.*?\]);/.exec(readFileSync("dist/sw.js", "utf8"))![1]) as string[]).filter((f) => f.startsWith(`./cores/${ruleset}/`)).map((f) => f.slice(1));
/** The addresses of the cores the worker keeps, in any of its caches. */
const keptCores = (page: Page) =>
  page
    .evaluate(async () => {
      const kept = await Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname)));
      return kept.flat().filter((path) => /^\/cores\/[^/]+\/nethack\./.test(path)).sort();
    })
    .catch(() => null);
const served = async (page: Page, path: string) => Number(await (await page.request.get(`${SITE}__served?path=${encodeURIComponent(path)}`)).text());

test.beforeEach(({ page }) => page.clock.install());
// a production build talks to the real project: past the fakes, nothing but this machine can be reached
test.use({ launchOptions: { args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] } });

test("a new version waits out a game in progress, then the landing page moves to it", async ({ page, context }) => {
  await page.goto(`${SITE}offline/`);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const [oldCache] = (await cacheNames(page))!;

  await page.getByLabel("Who are you?").fill(`Upd${Date.now() % 100000}`);
  await page.getByRole("button", { name: "Play Offline" }).click();
  const picker = page.getByRole("dialog", { name: "Choose your character" });
  await expect(picker).toBeVisible({ timeout: 15_000 });

  await page.request.get(`${SITE}__next-version`);
  // a refresh finds the new version, but the game stays on the one it started with
  await page.reload();
  await expect(picker).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => waiting(page), { timeout: 15_000 }).toBe(true);
  expect(await cacheNames(page)).toContain(oldCache);
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  const landing = await context.newPage();
  await landing.goto(`${SITE}offline/`);
  await holdsOff(landing);
  expect(await waiting(landing)).toBe(true);
  expect(await cacheNames(landing)).toContain(oldCache);

  await page.close();
  await expect.poll(async () => (await cacheNames(landing))?.includes(oldCache) ?? true, { timeout: 15_000 }).toBe(false);
  await expect.poll(() => waiting(landing)).toBe(false);
  await expect(landing.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 15_000 });
});

/** The offline home, controlled by its worker once its first download is in; returns the version's cache. */
async function offlineHome(page: Page): Promise<string> {
  await page.goto(`${SITE}offline/`);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  return (await cacheNames(page))![0];
}

/** Puts out a new version, and waits for the page to move to it. */
async function movesToNewVersion(page: Page, oldCache: string, next: string) {
  await page.evaluate(() => ((window as unknown as { mark: boolean }).mark = true));
  await page.request.get(`${SITE}__next-version${next}`);
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { mark?: boolean }).mark).catch(() => true), { timeout: 15_000 }).toBe(false);
  expect(await cacheNames(page)).not.toContain(oldCache);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 30_000 });
}

test("a new version with the same core keeps it, and fetches it no more", async ({ page }) => {
  const files = coreFiles("nethack-5.0.0");
  const oldCache = await offlineHome(page);
  const before = await Promise.all(files.map((f) => served(page, f)));

  await movesToNewVersion(page, oldCache, "");
  expect(await Promise.all(files.map((f) => served(page, f)))).toEqual(before);
  expect(await keptCores(page)).toEqual([...files].sort());
});

test("a new version with a changed core fetches it once, and keeps only the new one", async ({ page }) => {
  const oldCache = await offlineHome(page);
  expect(await keptCores(page)).toEqual(coreFiles("nethack-5.0.0").sort());

  await movesToNewVersion(page, oldCache, "?core=nethack-5.0.0");
  const kept = (await keptCores(page))!;
  expect(kept).toHaveLength(2);
  expect(kept.filter((f) => coreFiles("nethack-5.0.0").includes(f))).toEqual([]);
  expect(await Promise.all(kept.map((f) => served(page, f)))).toEqual([1, 1]);
});

test("a version that can't be downloaded asks for a refresh, in the status line and where Play was pressed, and another still plays", async ({ page }) => {
  const failure = "Couldn't download NetHack 5.0.0. Refresh the page to try again.";
  await page.request.get(`${SITE}__fail?path=${coreFiles("nethack-5.0.0").find((f) => f.endsWith(".wasm"))}`);
  await page.goto(`${SITE}offline/`);
  await expect(page.locator(".start-card [role=status]").getByText(failure)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("✓ Ready to play offline")).toHaveCount(0);

  await page.getByLabel("Who are you?").fill(`Fail${Date.now() % 100000}`);
  await page.getByRole("button", { name: /^Play Offline/ }).click();
  await expect(page.getByRole("alert")).toHaveText(failure);
  expect(new URL(page.url()).pathname).toBe("/offline/");

  // another version can still be played
  await page.getByLabel("Version").selectOption("nethack-5.0.1");
  await page.getByRole("button", { name: /^Play Offline/ }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 30_000 }).not.toBe("/offline/");
});

test("the landing page holds off while something is being typed", async ({ page }) => {
  await page.goto(`${SITE}offline/`);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const name = page.getByLabel("Who are you?");
  await name.fill("Typing");

  await page.request.get(`${SITE}__next-version`);
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  await expect.poll(() => waiting(page), { timeout: 15_000 }).toBe(true);
  await holdsOff(page);
  await expect(name).toHaveValue("Typing");

  await name.fill("");
  await expect.poll(() => waiting(page), { timeout: 15_000 }).toBe(false);
});

test("a tab open since the first install moves to a new version too", async ({ page }) => {
  await page.goto(`${SITE}offline/`);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => ((window as unknown as { mark: boolean }).mark = true));
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await page.request.get(`${SITE}__next-version`);
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { mark?: boolean }).mark).catch(() => true), { timeout: 15_000 }).toBe(false);
});

test("a landing tab being typed in isn't reloaded when another moves to a new version", async ({ page, context }) => {
  await page.goto(`${SITE}offline/`);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const [oldCache] = (await cacheNames(page))!;
  const other = await context.newPage();
  await other.goto(`${SITE}offline/`);
  const name = other.getByLabel("Who are you?");
  await name.fill("Typing");

  await page.request.get(`${SITE}__next-version`);
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  await expect.poll(async () => (await cacheNames(page))?.includes(oldCache) ?? true, { timeout: 15_000 }).toBe(false);
  await holdsOff(other);
  await expect(name).toHaveValue("Typing");
});

test("a second game tab, and one still at its start, hold off a new version", async ({ page, context }) => {
  await page.goto(`${SITE}offline/`);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.getByLabel("Who are you?").fill(`Two${Date.now() % 100000}`);
  await page.getByRole("button", { name: "Play Offline" }).click();
  await expect(page.getByRole("dialog", { name: "Choose your character" })).toBeVisible({ timeout: 15_000 });
  const second = await context.newPage();
  await second.goto(`${SITE}offline/play/`);
  await expect(second.locator(".dialog").first()).toBeVisible({ timeout: 15_000 });
  await page.close();

  await second.request.get(`${SITE}__next-version`);
  await second.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  await expect.poll(() => waiting(second), { timeout: 15_000 }).toBe(true);
  const landing = await context.newPage();
  await landing.goto(`${SITE}offline/`);
  await holdsOff(landing);
  expect(await waiting(landing)).toBe(true);

  await second.close();
  await expect.poll(() => waiting(landing), { timeout: 15_000 }).toBe(false);
});

/** The online home, controlled by its worker and with its version kept, with a new version on the server; returns the version's cache it has now. */
async function onlineHome(page: Page, context: BrowserContext): Promise<string> {
  await fakeServer(context);
  await fakeAppCheck(context);
  await page.goto(`${SITE}online/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // the version a new game is on comes down in the background, which would otherwise hold up Start
  await expect.poll(() => keptCores(page), { timeout: 30_000 }).toEqual(coreFiles("nethack-5.0.0").sort());
  const [oldCache] = (await cacheNames(page))!;
  await page.request.get(`${SITE}__next-version`);
  return oldCache;
}

/** Plays online, and is refused for being out of date. */
async function refusedAsOutdated(page: Page, context: BrowserContext) {
  await context.route("https://europe-west1-nethack-web-server.cloudfunctions.net/user", (route) => {
    const request = route.request();
    if (request.method() !== "POST" || request.postDataJSON().data?.method !== "startGame") return route.fallback();
    return route.fulfill({ status: 400, json: { error: { status: "INVALID_ARGUMENT", message: "out of date", details: { reason: OUTDATED } } }, headers: cors });
  });
  await page.getByLabel("Who are you?").fill(`Old${Date.now() % 100000}`);
  await page.getByRole("button", { name: "Play Online" }).click();
  await page.getByRole("button", { name: /^Start New Game/ }).click();
}

/** Keeps, across the tab's pages, every share of the download a bar showed and every state the note announced. */
async function recordProgress(page: Page) {
  await page.addInitScript(() => {
    const kept = (key: string) => JSON.parse(sessionStorage.getItem(key) ?? "[]") as unknown[];
    const keep = (key: string, value: unknown) => {
      const values = kept(key);
      if (values.at(-1) !== value) sessionStorage.setItem(key, JSON.stringify([...values, value]));
    };
    new MutationObserver(() => {
      const share = document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow");
      if (share) keep("shares", Number(share));
      const status = document.querySelector('.landing-note [role="status"]')?.textContent;
      if (status) keep("states", status);
    }).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
  });
}
const recorded = (page: Page, key: "shares" | "states") => page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) ?? "[]") as (number | string)[], key);
const NOTE = /Your games are safe\./;
const PLAY = /^Play Online/;

test.afterEach(async ({ request }) => {
  await request.get(`${SITE}__pace`);
  await request.get(`${SITE}__fail`);
  await request.get(`${SITE}__restore`);
});

test("a page the server finds too old to start a game goes straight to the home, which moves to the new version", async ({ page, context }) => {
  // kept across the tab's pages, as the game page is gone by the time it could be asked
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.body?.textContent?.includes("The server can't continue this game")) sessionStorage.setItem("sawRefused", "1");
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  const oldCache = await onlineHome(page, context);
  await refusedAsOutdated(page, context);
  const note = page.getByText(NOTE);
  await expect(note).toBeVisible({ timeout: 15_000 });
  expect(new URL(page.url()).pathname).toBe("/online/");

  await expect.poll(async () => (await cacheNames(page))?.includes(oldCache) ?? true, { timeout: 15_000 }).toBe(false);
  await expect.poll(() => waiting(page)).toBe(false);
  await expect(note).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("sawRefused"))).toBeNull();
});

test("the home a page too old was sent to shows the new version coming down, then loads it", async ({ page, context }) => {
  await recordProgress(page);
  const oldCache = await onlineHome(page, context);
  await page.request.get(`${SITE}__pace?ms=80`);
  await refusedAsOutdated(page, context);
  await expect(page.getByRole("progressbar")).toBeVisible({ timeout: 15_000 });
  // this page is the old version, which the server would only refuse again
  await expect(page.getByRole("button", { name: PLAY })).toBeDisabled();

  await expect.poll(async () => (await cacheNames(page))?.includes(oldCache) ?? true, { timeout: 30_000 }).toBe(false);
  await expect(page.getByText(NOTE)).toHaveCount(0, { timeout: 15_000 });
  const shares = (await recorded(page, "shares")) as number[];
  expect(shares.filter((s) => s > 0 && s < 100).length).toBeGreaterThan(2);
  expect(shares).toEqual([...shares].sort((a, b) => a - b));
  // the painted tiles are over half of it, and must come in by parts, not all at once
  expect(Math.max(...shares.map((s, i) => s - (shares[i - 1] ?? 0)))).toBeLessThan(25);
  const states = await recorded(page, "states");
  expect(shares.at(-1)).toBe(100);
  expect(states.every((s) => !/Couldn't/.test(String(s)))).toBe(true);
  await expect(page.getByRole("button", { name: PLAY })).toBeEnabled();
});

test("a new version that fails to download leaves the old one in place, and Try Again gets it", async ({ page, context }) => {
  const oldCache = await onlineHome(page, context);
  await page.request.get(`${SITE}__fail?path=/tiles/tiles64.png`);
  await refusedAsOutdated(page, context);
  const retry = page.getByRole("button", { name: "Try Again" });
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Couldn't download the update.")).toBeVisible();
  await expect(page.getByRole("button", { name: PLAY })).toBeDisabled();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  // the browser looks again by itself a moment after loading a page: that one fails too, so only Try Again can get it
  const failures = async () => Number(await (await page.request.get(`${SITE}__failed`)).text());
  let seen = -1;
  await expect
    .poll(
      async () => {
        const before = seen;
        await page.waitForTimeout(3000);
        seen = await failures();
        return seen === before && !(await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => !!r?.installing)));
      },
      { timeout: 30_000, intervals: [0] },
    )
    .toBe(true);
  await expect(retry).toBeVisible();
  expect(await waiting(page)).toBe(false);
  expect(await cacheNames(page)).toContain(oldCache);

  await page.request.get(`${SITE}__fail`);
  await retry.click();
  await expect.poll(async () => (await cacheNames(page))?.includes(oldCache) ?? true, { timeout: 30_000 }).toBe(false);
  await expect(page.getByText(NOTE)).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: PLAY })).toBeEnabled();
});

test("a home reached once the new version is down says a game in another tab holds it, then loads it", async ({ page, context }) => {
  const oldCache = await onlineHome(page, context);
  const game = await context.newPage();
  await game.goto(`${SITE}offline/`);
  await game.getByLabel("Who are you?").fill(`Hold${Date.now() % 100000}`);
  await game.getByRole("button", { name: "Play Offline" }).click();
  await expect(game.getByRole("dialog", { name: "Choose your character" })).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  await expect.poll(() => waiting(page), { timeout: 15_000 }).toBe(true);

  await page.goto(`${SITE}online/?outdated`);
  await expect(page.getByText("Close any other tab with a game open to finish the update.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  const name = page.getByLabel("Who are you?");
  await name.fill("Waiting");
  await expect(page.getByRole("button", { name: PLAY })).toBeDisabled();
  await name.fill("");
  expect(await cacheNames(page)).toContain(oldCache);

  await game.close();
  await expect.poll(async () => (await cacheNames(page))?.includes(oldCache) ?? true, { timeout: 15_000 }).toBe(false);
  await expect(page.getByText(NOTE)).toHaveCount(0, { timeout: 15_000 });
});

test("the offline home's first visit shows the game coming down, and Try Again after a failure", async ({ page }) => {
  await page.request.get(`${SITE}__fail?path=/tiles/tiles64.png`);
  await page.goto(`${SITE}offline/`);
  const retry = page.getByRole("button", { name: "Try Again" });
  await expect(page.getByText("Couldn't download the game for offline play.")).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => !!r?.active))).toBe(false);

  await page.request.get(`${SITE}__fail`);
  await page.request.get(`${SITE}__pace?ms=40`);
  await retry.click();
  const bar = page.getByRole("progressbar");
  await expect(page.getByText("Getting ready to play offline…")).toBeVisible();
  await expect.poll(async () => Number(await bar.getAttribute("aria-valuenow").catch(() => 0)), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 30_000 });
  await expect(bar).toHaveCount(0);
});

test("a page sent home for a new version that is already the newest shows no note, and plays", async ({ page, context }) => {
  await fakeServer(context);
  await fakeAppCheck(context);
  await page.request.get(`${SITE}__next-version`);
  // from the network, with no worker yet: the first download then takes the page over
  await page.goto(`${SITE}online/?outdated`);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);
  await holdsOff(page);
  await expect(page.getByText(NOTE)).toHaveCount(0);

  await page.getByLabel("Who are you?").fill(`New${Date.now() % 100000}`);
  await page.getByRole("button", { name: PLAY }).click();
  await expect(page.getByRole("button", { name: /^Start New Game/ })).toBeVisible();
});
