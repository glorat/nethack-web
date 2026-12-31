import { existsSync, readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const PROD = "http://127.0.0.1:5198/";

/** Each core's files, by their addresses in the build. */
const coreFiles = (ruleset: string) => (JSON.parse(/const CORE_FILES = (\[.*?\]);/.exec(readFileSync("dist/sw.js", "utf8"))![1]) as string[]).filter((f) => f.startsWith(`./cores/${ruleset}/`)).map((f) => f.slice(1));
const isCore = (path: string) => /^\/cores\/[^/]+\/nethack\./.test(path);
/** The addresses of the cores the worker keeps, in any of its caches. */
const keptCores = (page: Page) =>
  page.evaluate(async () => {
    const kept = await Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname)));
    return kept.flat().filter((path) => /^\/cores\/[^/]+\/nethack\./.test(path)).sort();
  });

test("the production build plays offline after one visit", async ({ page, context }) => {
  const firebase: string[] = [];
  page.on("request", (r) => {
    const { hostname, pathname } = new URL(r.url());
    if (/googleapis|firebase|cloudfunctions|gstatic/.test(hostname) || /\/firebase-|recaptcha/.test(pathname)) firebase.push(r.url());
  });
  await page.goto(`${PROD}offline/`);
  await expect(page.getByRole("button", { name: /^Play Online/ })).toHaveCount(0);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 15_000 });
  // the first load isn't controlled yet; one reload puts the page under the worker
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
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
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible();
});

test("a first visit downloads only the chosen version, and one chosen later downloads too and plays offline", async ({ page, context }) => {
  const asked = new Set<string>();
  context.on("request", (r) => {
    const { pathname } = new URL(r.url());
    if (isCore(pathname)) asked.add(pathname);
  });
  await page.goto(`${PROD}offline/`);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 30_000 });
  expect([...asked].sort()).toEqual(coreFiles("nethack-5.0.0").sort());
  expect(await keptCores(page)).toEqual(coreFiles("nethack-5.0.0").sort());

  await page.getByLabel("Version").selectOption("nethack-5.0.1");
  await expect.poll(() => keptCores(page), { timeout: 30_000 }).toEqual([...coreFiles("nethack-5.0.0"), ...coreFiles("nethack-5.0.1")].sort());
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await page.getByLabel("Who are you?").fill(`Ver${Date.now() % 100000}`);
  await page.getByRole("button", { name: /^Play Offline/ }).click();
  await expect(page.getByRole("dialog", { name: "Choose your character" })).toBeVisible({ timeout: 15_000 });
  expect(new URL(page.url()).searchParams.get("ruleset")).toBe("nethack-5.0.1");
});

test("the production build can be installed as an app, whose icons and home page work offline", async ({ page, context }) => {
  await page.goto(`${PROD}offline/`);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 15_000 });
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
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 15_000 });
});

test("tile sets other than the default, and the map's fallback font, are kept offline once used rather than fetched in advance", async ({ page, context }) => {
  const precache = JSON.parse(/const PRECACHE = (\[.*?\]);/.exec(readFileSync("dist/sw.js", "utf8"))![1]) as string[];
  expect(precache).toContain("./tiles/tiles64.png");
  expect(precache).not.toContain("./tiles/geoduck15x25.bmp");
  expect(precache).not.toContain("./fonts/JuliaMono-Regular.ttf");
  await page.goto(`${PROD}offline/`);
  await expect(page.getByText("✓ Ready to play offline")).toBeVisible({ timeout: 15_000 });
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
