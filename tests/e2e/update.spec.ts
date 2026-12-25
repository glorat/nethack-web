import { expect, test, type Page } from "@playwright/test";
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

test.beforeEach(({ page }) => page.clock.install());
// a production build talks to the real project: past the fakes, nothing but this machine can be reached
test.use({ launchOptions: { args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] } });

test("a new version waits out a game in progress, then the landing page moves to it", async ({ page, context }) => {
  await page.goto(`${SITE}offline/`);
  await expect(page.getByText("Ready to play offline")).toBeVisible({ timeout: 15_000 });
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
  await expect(landing.getByText("Ready to play offline")).toBeVisible({ timeout: 15_000 });
});

test("the landing page holds off while something is being typed", async ({ page }) => {
  await page.goto(`${SITE}offline/`);
  await expect(page.getByText("Ready to play offline")).toBeVisible({ timeout: 15_000 });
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
  await expect(page.getByText("Ready to play offline")).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => ((window as unknown as { mark: boolean }).mark = true));
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await page.request.get(`${SITE}__next-version`);
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { mark?: boolean }).mark).catch(() => true), { timeout: 15_000 }).toBe(false);
});

test("a landing tab being typed in isn't reloaded when another moves to a new version", async ({ page, context }) => {
  await page.goto(`${SITE}offline/`);
  await expect(page.getByText("Ready to play offline")).toBeVisible({ timeout: 15_000 });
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
  await expect(page.getByText("Ready to play offline")).toBeVisible({ timeout: 15_000 });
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

test("a page the server finds too old to start a game goes straight to the home, which moves to the new version", async ({ page, context }) => {
  await fakeServer(context);
  await fakeAppCheck(context);
  await context.route("https://europe-west1-nethack-web-server.cloudfunctions.net/user", (route) => {
    const request = route.request();
    if (request.method() !== "POST" || request.postDataJSON().data?.method !== "startGame") return route.fallback();
    return route.fulfill({ status: 400, json: { error: { status: "INVALID_ARGUMENT", message: "out of date", details: { reason: OUTDATED } } }, headers: cors });
  });
  // kept across the tab's pages, as the game page is gone by the time it could be asked
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.body?.textContent?.includes("The server can't continue this game")) sessionStorage.setItem("sawRefused", "1");
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await page.goto(`${SITE}online/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const [oldCache] = (await cacheNames(page))!;

  await page.request.get(`${SITE}__next-version`);
  await page.getByLabel("Who are you?").fill(`Old${Date.now() % 100000}`);
  await page.getByRole("button", { name: "Play Online" }).click();
  await page.getByRole("button", { name: /^Start New Game/ }).click();
  const note = page.getByText("There's a new version of nethack.app.");
  await expect(note).toBeVisible({ timeout: 15_000 });
  expect(new URL(page.url()).pathname).toBe("/online/");

  await expect.poll(async () => (await cacheNames(page))?.includes(oldCache) ?? true, { timeout: 15_000 }).toBe(false);
  await expect.poll(() => waiting(page)).toBe(false);
  await expect(note).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("sawRefused"))).toBeNull();
});
