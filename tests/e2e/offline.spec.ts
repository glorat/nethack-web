import { existsSync, readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const PROD = "http://127.0.0.1:5198/";

const row = (page: Page, version: string) => page.locator(".offline-cores li").filter({ hasText: version });

/** The offline home's list of what's kept for playing without a connection, which shows once the site is. */
const kept = (page: Page) => page.getByText("Downloaded versions play without a connection.");

/** Answers whatever the game asks, choosing a Valkyrie in the picker, until the core waits for a command. */
async function untilPlaying(page: Page) {
  const dialog = page.getByRole("dialog");
  for (;;) {
    await dialog.or(page.locator(".app[data-commanding]")).first().waitFor({ timeout: 15_000 });
    if (!(await dialog.isVisible())) return;
    const shown = await dialog.innerText();
    const text = shown.toLowerCase();
    if (text.includes("choose your character")) {
      await dialog.getByRole("listbox", { name: "Race" }).getByRole("option", { name: "human" }).click();
      await dialog.getByRole("listbox", { name: "Role" }).getByRole("option", { name: /Valkyrie/ }).click();
      for (const group of ["Gender", "Alignment"]) await dialog.getByRole("radiogroup", { name: group }).locator("button:not([disabled])").first().click();
      await dialog.getByRole("button", { name: "Play" }).click();
    } else if (text.includes("shall i pick") || text.includes("is this ok")) await page.keyboard.press("y");
    else if (text.includes("tutorial")) await dialog.getByRole("button", { name: /just start play/i }).click();
    else if (await dialog.getByRole("button", { name: "OK", exact: true }).isVisible()) await dialog.getByRole("button", { name: "OK", exact: true }).click();
    else await page.keyboard.press("Escape");
    await page.waitForFunction((was) => document.querySelector<HTMLElement>('[role="dialog"]')?.innerText !== was, shown, { polling: "raf" });
  }
}

test("the production build plays offline after one visit", async ({ page, context }) => {
  const firebase: string[] = [];
  page.on("request", (r) => {
    const { hostname, pathname } = new URL(r.url());
    if (/googleapis|firebase|cloudfunctions|gstatic/.test(hostname) || /\/firebase-|recaptcha/.test(pathname)) firebase.push(r.url());
  });
  await page.goto(`${PROD}offline/`);
  await expect(page.getByRole("button", { name: /^Play Online/ })).toHaveCount(0);
  await expect(kept(page)).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Download: NetHack 5.0.0" }).click();
  await expect(row(page, "NetHack 5.0.0")).toContainText("✓ Downloaded", { timeout: 15_000 });
  await expect(row(page, "NetHack 5.0.1").getByRole("button", { name: "Download: NetHack 5.0.1" })).toBeVisible();
  // the first load isn't controlled yet; one reload puts the page under the worker
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(row(page, "NetHack 5.0.0")).toContainText("✓ Downloaded");
  // the room's tiles and the page's faces come from the worker's copy too
  await expect.poll(() => page.evaluate(async () => (await fetch("/tiles/tiles64.png")).ok)).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await document.fonts.ready, document.fonts.check("20px VT323") && document.fonts.check("14px 'IBM Plex Mono'")))).toBe(true);
  await page.getByLabel("Who are you?").fill(`Off${Date.now() % 100000}`);
  await page.getByRole("button", { name: "Play Offline" }).click();
  const picker = page.getByRole("dialog", { name: "Choose your character" });
  await expect(picker).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await expect(picker).toBeVisible({ timeout: 15_000 });

  expect(firebase).toEqual([]);
  // any other address is the app's too, which says there's nothing there
  await page.goto(`${PROD}nowhere`);
  await expect(page.getByText("There's nothing at this address.")).toBeVisible();
  await page.getByRole("link", { name: "Back to nethack.app" }).click();
  await expect(page).toHaveURL(`${PROD}offline/`);
  await expect(kept(page)).toBeVisible();
});

test("a version this device hasn't downloaded says so when started offline, and the home is a link away", async ({ page, context }) => {
  await page.goto(`${PROD}offline/`);
  await expect(kept(page)).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.getByLabel("Version").selectOption("nethack-5.0.1");
  await page.getByLabel("Who are you?").fill(`Nocore${Date.now() % 100000}`);
  await page.getByRole("button", { name: /^Play Offline/ }).click();
  await expect(page.getByText("NetHack couldn't be loaded. Go back to the home page and try again.")).toBeVisible({ timeout: 15_000 });
  // by keyboard: the page has no game to take the keys
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Back to the home page" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${PROD}offline/`);
  await expect(row(page, "NetHack 5.0.1").getByRole("button", { name: "Download: NetHack 5.0.1" })).toBeVisible();
  // no game was started, so the name can start one on another version
  await expect(page.getByRole("button", { name: /^Continue/ })).toHaveCount(0);
  await expect(page.getByLabel("Version")).toBeVisible();
});

test("a browser that won't keep a core still plays it while connected", async ({ page }) => {
  await page.addInitScript(() => {
    Cache.prototype.put = () => Promise.reject(new DOMException("full", "QuotaExceededError"));
  });
  await page.goto(`${PROD}offline/`);
  await expect(kept(page)).toBeVisible({ timeout: 15_000 });
  await row(page, "NetHack 5.0.0").getByRole("button", { name: "Download: NetHack 5.0.0" }).click();
  await expect(row(page, "NetHack 5.0.0")).toContainText("This browser won't keep it, so it plays only while connected.");
  await page.getByLabel("Who are you?").fill(`Full${Date.now() % 100000}`);
  await page.getByRole("button", { name: /^Play Offline/ }).click();
  await expect(page.getByRole("dialog", { name: "Choose your character" })).toBeVisible({ timeout: 15_000 });
});

test("a version played once is kept for playing offline, with no download asked for", async ({ page, context }) => {
  await page.goto(`${PROD}offline/`);
  await expect(kept(page)).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.getByLabel("Version").selectOption("nethack-5.0.1");
  const name = `Once${Date.now() % 100000}`;
  await page.getByLabel("Who are you?").fill(name);
  await page.getByRole("button", { name: /^Play Offline/ }).click();
  await untilPlaying(page);
  const title = await page.locator(".stats-title").innerText();
  await page.keyboard.press("S");
  await expect(page.getByRole("button", { name: `Continue Offline as ${name}` })).toBeVisible();

  await context.setOffline(true);
  await page.goto(`${PROD}offline/`);
  await expect(row(page, "NetHack 5.0.1")).toContainText("✓ Downloaded");
  await expect(row(page, "NetHack 5.0.0").getByRole("button", { name: "Download: NetHack 5.0.0" })).toBeVisible();
  // an address naming the other version still carries on the game, on the version it's on
  await page.goto(`${PROD}offline/play/?name=${name}&ruleset=nethack-5.0.0`);
  await expect(page.locator(".messages")).toContainText(/welcome back/i, { timeout: 15_000 });
  await expect(page.locator(".stats-title")).toHaveText(title);
});

test("checking Game Settings keeps the core it checks with, ready to play offline", async ({ page, context }) => {
  await page.goto(`${PROD}offline/`);
  await expect(kept(page)).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.getByRole("button", { name: "Game Settings…" }).click();
  const editor = page.getByRole("dialog", { name: "Game Settings" });
  const text = editor.getByLabel("Options file", { exact: true });
  await text.fill(`${await text.inputValue()}OPTIONS=!time\n`);
  await editor.getByRole("button", { name: "OK" }).click();
  await expect(editor).toBeHidden({ timeout: 15_000 });

  await context.setOffline(true);
  await page.reload();
  await expect(row(page, "NetHack 5.0.0")).toContainText("✓ Downloaded");
});

test("the cores aren't downloaded in advance", () => {
  const precache = JSON.parse(/const PRECACHE = (\[.*?\]);/.exec(readFileSync("dist/sw.js", "utf8"))![1]) as string[];
  expect(precache.filter((f) => f.startsWith("./cores/") && !f.endsWith(".bmp"))).toEqual([]);
});

test("the production build can be installed as an app, whose icons and home page work offline", async ({ page, context }) => {
  await page.goto(`${PROD}offline/`);
  await expect(kept(page)).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBeTruthy();

  await context.setOffline(true);
  const manifest = await page.evaluate(async (url) => (await fetch(url)).json(), href!);
  expect(manifest).toMatchObject({ name: "nethack.app", start_url: "/", display: "standalone" });
  // a browser offers to install only with icons of at least these sizes, and a maskable one keeps the dragon whole in a circle
  const icons = manifest.icons as { src: string; sizes: string; purpose: string }[];
  expect(icons.map((i) => `${i.sizes} ${i.purpose}`).sort()).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
  for (const icon of icons) {
    const size = await page.evaluate(async (src) => {
      const bitmap = await createImageBitmap(await (await fetch(src)).blob());
      return `${bitmap.width}x${bitmap.height}`;
    }, icon.src);
    expect(size).toBe(icon.sizes);
  }
  await page.goto(new URL(manifest.start_url, PROD).href);
  await expect(kept(page)).toBeVisible({ timeout: 15_000 });
});

test("tile sets other than the default, and the map's fallback font, are kept offline once used rather than fetched in advance", async ({ page, context }) => {
  const precache = JSON.parse(/const PRECACHE = (\[.*?\]);/.exec(readFileSync("dist/sw.js", "utf8"))![1]) as string[];
  expect(precache).toContain("./tiles/tiles64.png");
  expect(precache).not.toContain("./tiles/geoduck15x25.bmp");
  expect(precache).not.toContain("./fonts/JuliaMono-Regular.ttf");
  await page.goto(`${PROD}offline/`);
  await expect(kept(page)).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const ok = (path: string) => page.evaluate(async (path) => (await fetch(path).catch(() => null))?.ok ?? false, path);
  expect(await ok("/tiles/geoduck15x25.bmp")).toBe(true);

  await context.setOffline(true);
  expect(await ok("/tiles/geoduck15x25.bmp")).toBe(true);
  expect(await ok("/fonts/JuliaMono-Regular.ttf")).toBe(false);
});

test("a production build answers each page's address with the app, which shows that page, and its root sends the visitor on", async ({ page }) => {
  // the production build's online pages would reach the real project
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  const titles: Record<string, string> = {
    "online/": "nethack.app · Online",
    "online/play/?name=Titled": "nethack.app · Online",
    "online/watch/?game=00000000-0000-4000-8000-000000000001": "Watching · nethack.app · Online",
    "online/scores/": "High Scores · nethack.app · Online",
    "offline/": "nethack.app · Offline",
    "offline/play/?name=Titled": "nethack.app · Offline",
    "nowhere/": "Nothing here · nethack.app",
    "terms/": "Terms of Use · nethack.app",
    "privacy/": "Privacy Policy · nethack.app",
  };
  for (const [path, title] of Object.entries(titles)) {
    await page.goto(`${PROD}${path}`);
    await expect(page).toHaveTitle(title);
  }
  await expect(page.getByText("There's nothing at this address.")).toHaveCount(0);
  await page.goto(`${PROD}nowhere/`);
  await expect(page.getByText("There's nothing at this address.")).toBeVisible();
  // the preview server answers a missing file with a page, where the host gives a 404 and the worker never installs
  const precache = JSON.parse(/const PRECACHE = (\[.*?\]);/.exec(readFileSync("dist/sw.js", "utf8"))![1]) as string[];
  expect(precache.filter((f) => !existsSync(`dist/${f.slice(2)}${f.endsWith("/") ? "index.html" : ""}`))).toEqual([]);
  // a link preview runs no script, so each of a mode's pages has its own copy of the app with its own head
  for (const [path, title] of Object.entries(titles).filter(([path]) => /^(online|offline)\//.test(path))) {
    const directory = path.replace(/\?.*/, "");
    const html = await (await page.request.get(`${PROD}${directory}`)).text();
    expect(html).toContain(`<title>${title}</title>`);
    expect(html).toContain(`<meta property="og:title" content="${title}" />`);
    expect(html).toContain(`<meta property="og:url" content="https://nethack.app/${directory}" />`);
    expect(html).toContain('<meta property="og:image" content="https://nethack.app/social.jpg" />');
    expect(html).toContain(directory.startsWith("online") ? "public high scores" : "seen by no one else");
  }

  await page.goto("about:blank");
  await page.goto(PROD);
  // the mode last visited
  await expect(page).toHaveURL(`${PROD}offline/`);
  await expect(page).toHaveTitle("nethack.app · Offline");
  // the root was replaced, so Back leaves the site rather than coming back to be sent on again
  await page.goBack();
  await expect(page).toHaveURL("about:blank");
});
