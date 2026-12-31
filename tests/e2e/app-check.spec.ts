import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { DEFAULT_RULESET, OFFERED_RULESETS } from "../../src/port/offered-rulesets";
import { rulesetLabel, rulesetsShown } from "../../src/port/ruleset-choice";
import { RULESETS } from "../../src/port/rulesets";
import { cors, fakeAppCheck, FAKE_RECAPTCHA, fakeServer, PROD, RECAPTCHA } from "./fake-server";

test.use({ serviceWorkers: "block" });

async function startOnlineGame(page: Page) {
  await page.goto(`${PROD}online/`);
  await page.getByLabel("Who are you?").fill("Checked");
  await page.getByRole("button", { name: "Play Online" }).click();
  await page.getByRole("button", { name: /^Start New Game/ }).click();
  const picker = page.getByRole("dialog", { name: "Choose your character" });
  await picker.waitFor({ timeout: 30_000 });
  // a human can be any role, and roles the race can\'t play are disabled
  await picker.getByRole("listbox", { name: "Race" }).getByRole("option", { name: "human" }).click();
  await picker.getByRole("listbox", { name: "Role" }).getByRole("option", { name: /Valkyrie/ }).click();
  await picker.getByRole("listbox", { name: "Race" }).locator("button:not([disabled])").first().click();
  for (const group of ["Gender", "Alignment"]) await picker.getByRole("radiogroup", { name: group }).locator("button:not([disabled])").first().click();
  await picker.getByRole("button", { name: "Play" }).click();
  const dialog = page.getByRole("dialog");
  const playing = page.locator(".app[data-commanding]");
  for (;;) {
    await dialog.or(playing).first().waitFor();
    if (!(await dialog.isVisible())) break;
    const shown = await dialog.innerText();
    const button = dialog.getByRole("button", { name: /just start play|^OK$/i }).first();
    if (await button.isVisible()) await button.click();
    else await page.keyboard.press("Escape");
    await page.waitForFunction((shown) => document.querySelector<HTMLElement>('[role="dialog"]')?.innerText !== shown, shown, { polling: "raf" });
  }
  await page.keyboard.type("ms");
}

const reachedAll = (seen: Map<string, unknown>) => expect.poll(() => [...seen.keys()].sort(), { timeout: 30_000 }).toEqual(["auth", "firestore", "functions"]);

test("a production build sends App Check tokens with every kind of call", async ({ page }) => {
  const seen = await fakeServer(page);
  let exchange = "";
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    exchange = route.request().url() + route.request().postData();
    return route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors });
  });
  await startOnlineGame(page);
  await reachedAll(seen);
  expect(exchange).toContain("exchangeRecaptchaEnterpriseToken");
  expect(exchange).toContain("recaptcha-token");
  expect(Object.fromEntries(seen)).toEqual({ auth: "app-check-token", firestore: "app-check-token", functions: "app-check-token" });
});

test("before an online game starts, the player is shown the notice and can read the terms and privacy policy", async ({ page }) => {
  await fakeServer(page);
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors }),
  );
  await page.goto(`${PROD}online/`);
  await page.getByLabel("Who are you?").fill("Checked");
  await page.getByRole("button", { name: "Play Online" }).click();
  await expect(page.getByRole("button", { name: /^Start New Game/ })).toBeVisible({ timeout: 30_000 });
  const notice = page.locator(".online-notice");
  await notice.getByRole("link", { name: "Privacy Policy" }).click();
  await expect(page).toHaveTitle("Privacy Policy · nethack.app");
  await page.getByRole("link", { name: "Terms of Use" }).click();
  await expect(page).toHaveTitle("Terms of Use · nethack.app");
});

test("a finished online game can be deleted from Your Games, after saying what that means, and is told when it can't be yet", async ({ page }) => {
  await fakeServer(page);
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors }),
  );
  const at = Date.parse("2026-11-01T12:00:00Z");
  const finished = (game: string, name: string, points: number) => ({ game, name, startedAt: at, endedAt: at, checked: true, result: { points, death: "killed by a newt", turns: 9 } });
  const games = [finished("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Agnes", 50), finished("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "Bert", 40)];
  const deletes: string[] = [];
  let boards = 0;
  await page.route("https://europe-west1-nethack-web-server.cloudfunctions.net/{user,publicApi}", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    const { method, input } = request.postDataJSON().data;
    if (method === "leaderboard") boards++;
    if (method === "finishedGames") return route.fulfill({ json: { result: { games } }, headers: cors });
    if (method !== "deleteGame") return route.fallback();
    deletes.push(input.game);
    if (deletes.length === 1) return route.fulfill({ status: 400, json: { error: { status: "FAILED_PRECONDITION", message: "not saved" } }, headers: cors });
    return route.fulfill({ json: { result: { status: "deleted" } }, headers: cors });
  });
  // from the home, so the high scores it was on are already showing
  await page.goto(`${PROD}online/`);
  await expect.poll(() => boards).toBeGreaterThan(0);
  await page.getByRole("link", { name: "All Your Games" }).click();
  const panel = page.locator("section", { has: page.getByRole("heading", { name: "Finished games" }) });
  await expect(panel.getByRole("listitem")).toHaveCount(2);
  const remove = panel.getByRole("button", { name: /^Delete Agnes's game/ });
  await remove.click();
  const asking = panel.getByRole("group", { name: /^Delete Agnes's game/ });
  await expect(asking).toContainText("you can't undo it");
  await expect(asking.getByRole("button", { name: "Keep It" })).toBeFocused();
  await asking.getByRole("button", { name: "Keep It" }).click();
  await expect(asking).toHaveCount(0);
  await expect(remove).toBeFocused();
  expect(deletes).toEqual([]);

  await remove.click();
  await asking.getByRole("button", { name: "Delete Game" }).press("Enter");
  await expect(asking.getByRole("alert")).toContainText("still being saved");
  await expect(asking.getByRole("button", { name: "Delete Game" })).toBeFocused();
  await asking.getByRole("button", { name: "Keep It" }).click();
  await expect(panel.getByRole("listitem")).toHaveCount(2);

  const before = boards;
  await remove.click();
  await asking.getByRole("button", { name: "Delete Game" }).click();
  await expect(panel.getByRole("status")).toHaveText(/^Deleted Agnes's game of /);
  await expect(panel.getByRole("listitem")).toHaveCount(1);
  await expect(panel.getByRole("listitem")).toContainText("Bert");
  expect(deletes).toEqual([games[0]!.game, games[0]!.game]);
  // back on the home without a new page, the high scores it was on are asked again
  await page.getByRole("link", { name: "Play", exact: true }).click();
  await expect(page.locator(".start-frame")).toBeVisible();
  await expect.poll(() => boards).toBeGreaterThan(before);
});

test("the home shows the latest few finished games beside Play, each opening its game, the last as a tombstone to watch, and the way to all of them", async ({ page }) => {
  await fakeServer(page);
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors }),
  );
  const id = (n: number) => `0000000${n}-0000-4000-8000-00000000000${n}`;
  const games = [1, 2, 3, 4, 5, 6, 7].map((n) => {
    const at = Date.parse(`2026-11-0${n}T12:00:00Z`);
    return { game: id(n), name: `Hero${n}`, startedAt: at, endedAt: at, checked: true, result: { points: n * 100, death: "killed by a newt", turns: n } };
  });
  await page.route("https://europe-west1-nethack-web-server.cloudfunctions.net/{user,publicApi}", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    if (request.postDataJSON().data.method === "finishedGames") return route.fulfill({ json: { result: { games } }, headers: cors });
    return route.fallback();
  });
  await page.goto(`${PROD}online/`);
  const yours = page.locator("section", { has: page.getByRole("heading", { name: "Your games", exact: true }) });
  const rows = yours.getByRole("listitem");
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toContainText("Hero7");
  await expect(rows.nth(4)).toContainText("Hero3");
  await expect(rows.nth(0).getByRole("link")).toHaveAttribute("href", new RegExp(`watch/\\?game=${id(7)}$`));
  await expect(yours.getByRole("button")).toHaveCount(0);
  // the player's own, in Play's column
  const [list, play] = [await yours.boundingBox(), await page.locator(".start-frame").boundingBox()];
  expect(list!.x).toBe(play!.x);
  await expect(page.getByRole("link", { name: /^Watch Hero7's game of .*: 700 points, killed by a newt$/ })).toHaveAttribute("href", new RegExp(`watch/\\?game=${id(7)}$`));

  await yours.getByRole("link", { name: "All Your Games" }).click();
  await expect(page).toHaveURL(/\/online\/games\/$/);
  await expect(page).toHaveTitle("Your Games · nethack.app · Online");
  await expect(page.locator("section", { has: page.getByRole("heading", { name: "Finished games" }) }).getByRole("listitem")).toHaveCount(7);
});

test("the player's games in progress each show which version they're on, and a new one is on the version picked beside Start New Game", async ({ page }) => {
  await fakeServer(page);
  await fakeAppCheck(page);
  const at = Date.parse("2026-12-01T12:00:00Z");
  // the default's played first, so the game to continue isn't on it
  const games = RULESETS.map((ruleset, n) => ({ game: `0000000${n}-0000-4000-8000-00000000000${n}`, name: `Hero${n}`, ruleset, startedAt: at, lastPlayedAt: at + (ruleset === DEFAULT_RULESET ? 0 : n + 1) * 60_000 }));
  await page.route("https://europe-west1-nethack-web-server.cloudfunctions.net/{user,publicApi}", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    if (request.postDataJSON().data.method === "listGames") return route.fulfill({ json: { result: { games } }, headers: cors });
    return route.fallback();
  });
  // each list's line for a game ends with its version, if any is shown
  const saysVersion = async (row: Locator, g: (typeof games)[number]) => {
    const line = row.filter({ hasText: g.name }).locator("small");
    if (rulesetsShown) await expect(line).toHaveText(new RegExp(`^Last played .*, ${rulesetLabel(g.ruleset).replaceAll(".", "\\.")}$`));
    else await expect(line).not.toContainText("NetHack");
  };
  const latest = games.reduce((a, b) => (b.lastPlayedAt > a.lastPlayedAt ? b : a));
  await page.goto(`${PROD}online/`);
  await expect(page.getByRole("button", { name: /^Continue/ })).toHaveAccessibleName(`Continue Online as ${latest.name}${rulesetsShown ? ` (${rulesetLabel(latest.ruleset)})` : ""}`);
  const play = page.locator(".start-frame");
  await expect(play.getByText(rulesetLabel(latest.ruleset), { exact: true })).toHaveCount(rulesetsShown ? 1 : 0);
  if (rulesetsShown) await expect(play.getByText(rulesetLabel(latest.ruleset), { exact: true })).toBeVisible();
  // a screen reader hears it once, in Continue's name
  expect((await play.ariaSnapshot()).split(rulesetLabel(latest.ruleset)).length - 1).toBe(rulesetsShown ? 1 : 0);
  // Continue and Enter ignore it, so it waits for a new game
  await expect(page.getByLabel("Version")).toHaveCount(0);
  const inProgress = page.locator("section", { has: page.getByRole("heading", { name: "Your games in progress" }) }).getByRole("listitem");
  await expect(inProgress).toHaveCount(games.length);
  for (const g of games) await saysVersion(inProgress, g);

  await page.getByLabel("Who are you?").fill("Agnes");
  await page.getByRole("button", { name: /^Play Online/ }).click();
  const choice = page.locator(".online-choice").getByRole("listitem");
  await expect(choice).toHaveCount(games.length);
  for (const g of games) await saysVersion(choice, g);

  const version = page.getByLabel("Version");
  if (!rulesetsShown) return void (await expect(version).toHaveCount(0));
  await expect(version.locator("option")).toHaveText(OFFERED_RULESETS.map(rulesetLabel));
  await expect(version).toHaveValue(DEFAULT_RULESET);
  const other = OFFERED_RULESETS.find((r) => r !== DEFAULT_RULESET)!;
  await version.selectOption(other);
  await page.getByRole("button", { name: "Start New Game as Agnes" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("ruleset")).toBe(other);
});

test("Your Games says so when the player hasn't finished an online game, and the home shows none of them", async ({ page }) => {
  await fakeServer(page);
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors }),
  );
  await page.route("https://europe-west1-nethack-web-server.cloudfunctions.net/{user,publicApi}", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    if (request.postDataJSON().data.method === "finishedGames") return route.fulfill({ json: { result: { games: [] } }, headers: cors });
    return route.fallback();
  });
  await page.goto(`${PROD}online/games/`);
  await expect(page.locator("main")).toContainText("You haven't finished an online game yet.");
  await page.locator("main").getByRole("link", { name: "Play" }).click();
  await expect(page.locator(".start-frame")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your games", exact: true })).toHaveCount(0);
});

test("Your Games says when the server can't list the player's games", async ({ page }) => {
  await fakeServer(page);
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors }),
  );
  await page.route("https://europe-west1-nethack-web-server.cloudfunctions.net/{user,publicApi}", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    if (request.postDataJSON().data.method === "finishedGames") return route.fulfill({ status: 500, json: { error: { status: "INTERNAL", message: "failed" } }, headers: cors });
    return route.fallback();
  });
  await page.goto(`${PROD}online/games/`);
  await expect(page.locator("main").getByRole("alert")).toHaveText("Can't reach the server right now. Try again in a moment.");
});

test("a scored online game's link can be copied from Your Games, and one without a score has none", async ({ page }) => {
  await fakeServer(page);
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors }),
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => void ((window as unknown as { copied: string }).copied = text) } });
  });
  const at = Date.parse("2026-11-01T12:00:00Z");
  const games = [
    { game: "3f9c2a7e-5b1d-4c8e-9a62-7d0e4b81c3f5", name: "Agnes", startedAt: at, endedAt: at, checked: true, result: { points: 50, death: "killed by a newt", turns: 9 } },
    { game: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "Bert", startedAt: at, endedAt: at, checked: false },
  ];
  await page.route("https://europe-west1-nethack-web-server.cloudfunctions.net/{user,publicApi}", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    if (request.postDataJSON().data.method === "finishedGames") return route.fulfill({ json: { result: { games } }, headers: cors });
    return route.fallback();
  });
  await page.goto(`${PROD}online/games/`);
  const panel = page.locator("section", { has: page.getByRole("heading", { name: "Finished games" }) });
  await expect(panel.getByRole("listitem")).toHaveCount(2);
  await expect(panel.getByRole("button", { name: /^Share Bert's game/ })).toHaveCount(0);
  await panel.getByRole("button", { name: /^Share Agnes's game/ }).click();
  await expect(panel.getByRole("status")).toHaveText(/^Copied the link to Agnes's game of /);
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(`${new URL(PROD).origin}/g/P5wqflsdTI6aYn0OS4HD9Q`);
});

test("a watched game's chronicle gives chapters to jump to, and a link can open at one", async ({ page }) => {
  await fakeServer(page);
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors }),
  );
  const recording = readFileSync(new URL("../headless/golden/nethack-5.0.0/valkyrie.txt", import.meta.url), "utf8");
  const lines = recording.split("\n");
  const lineOfTurn = (turn: number) => lines.findIndex((l) => new RegExp(`^\\d+ T ${turn}\\b`).test(l)) + 1;
  const game = "3f9c2a7e-5b1d-4c8e-9a62-7d0e4b81c3f5";
  await page.route(`**/v1/games/${game}/recording.txt`, (route) =>
    route.fulfill({ contentType: "text/plain", body: `${JSON.stringify({ game, uid: "player" })}\n${recording}` }),
  );
  // the game is over, so following it finds nothing more
  await page.route("https://firestore.googleapis.com/**", (route) => route.abort());
  await page.route(`**/v1/games/${game}/story.json`, (route) =>
    route.fulfill({
      json: {
        chronicle: [
          { turn: 50, line: lineOfTurn(50), flags: 0x8000, text: "entered level 2, the Dungeons of Doom" },
          { turn: 150, line: lineOfTurn(150), flags: 0x20, text: "hit with a wielded weapon for the first time" },
        ],
        achievements: [],
      },
    }),
  );
  await page.goto(`${PROD}online/watch/?game=${game}`);
  const chapters = page.getByRole("group", { name: "Chapters" });
  await expect(chapters.getByRole("button")).toHaveText(["T50 Entered level 2, the Dungeons of Doom", "T150 Hit with a wielded weapon for the first time"], { timeout: 30_000 });
  await chapters.getByRole("button", { name: /Hit with a wielded weapon/ }).click();
  await expect(page.getByText(/^Turn 150 of \d+$/)).toBeVisible({ timeout: 30_000 });
  await expect(chapters.getByRole("button", { name: /Hit with a wielded weapon/ })).toHaveAttribute("aria-current", "step");
  expect(new URL(page.url()).searchParams.get("line")).toBe(String(lineOfTurn(150)));
  // the address now opens there
  await page.reload();
  await expect(page.getByText(/^Turn 150 of \d+$/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  // the share page's last moments: a turn, playing on from there
  await page.goto(`${PROD}online/watch/?game=${game}&turn=200&play=1`);
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^Turn 20\d of \d+$/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  // going elsewhere by turn leaves nothing in the address to come back to
  await page.getByRole("slider", { name: "Turn" }).fill("60");
  await expect(page.getByText(/^Turn 60 of \d+$/)).toBeVisible({ timeout: 30_000 });
  for (const name of ["line", "turn", "play"]) expect(new URL(page.url()).searchParams.has(name)).toBe(false);
});

test("a watched game that can't be followed says new moves have stopped coming in", async ({ page }) => {
  await fakeServer(page);
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors }),
  );
  // still being played: up to a key well before its end
  const all = readFileSync(new URL("../headless/golden/nethack-5.0.0/valkyrie.txt", import.meta.url), "utf8").split("\n");
  const recording = `${all.slice(0, all.findIndex((l, i) => i > 200 && / k /.test(l))).join("\n")}\n`;
  const game = "3f9c2a7e-5b1d-4c8e-9a62-7d0e4b81c3f6";
  await page.route(`**/v1/games/${game}/recording.txt`, (route) =>
    route.fulfill({ contentType: "text/plain", body: `${JSON.stringify({ game, uid: "player" })}\n${recording}` }),
  );
  // the full Firestore client, which only following loads, can't be had
  await page.route("**/assets/index.esm-*.js", (route) => route.abort());
  await page.goto(`${PROD}online/watch/?game=${game}`);
  await expect(page.getByRole("status").filter({ hasText: "New moves have stopped coming in" })).toBeVisible({ timeout: 30_000 });
});

const exchange = (page: Page, answer: () => "token" | "brief" | "refuse" | "unreachable") =>
  page.route("https://content-firebaseappcheck.googleapis.com/**", (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const kind = answer();
    if (kind === "unreachable") return route.abort();
    if (kind === "refuse") return route.fulfill({ status: 403, json: { error: { code: 403, status: "PERMISSION_DENIED" } }, headers: cors });
    return route.fulfill({ json: { token: "app-check-token", ttl: kind === "brief" ? "1s" : "3600s" }, headers: cors });
  });

const fakeRecaptcha = (page: Page) => page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));

const untilReturned = async (page: Page, check: () => Promise<boolean>) =>
  expect
    .poll(
      async () => {
        await page.keyboard.type("ms").catch(() => {});
        return check();
      },
      { timeout: 30_000, intervals: [1000] },
    )
    .toBe(true);

for (const [failure, respond] of [
  ["can't load", (route) => route.abort()],
  ["loads but never gets ready", (route) => route.fulfill({ contentType: "text/javascript", body: "window.grecaptcha = { enterprise: { ready() {} } };" })],
] as [string, Parameters<Page["route"]>[1]][]) {
  test(`nothing goes to the server while reCAPTCHA ${failure}, and offline play is still there`, async ({ page }) => {
    const seen = await fakeServer(page);
    await page.route(RECAPTCHA, respond);
    await page.goto(`${PROD}online/`);
    await page.getByLabel("Who are you?").fill("Checked");
    await page.getByRole("button", { name: "Play Online" }).click();
    await expect(page.getByText("Connecting…")).toBeVisible();
    await page.waitForTimeout(6000);
    await expect(page.getByText("Connecting…")).toBeVisible();
    expect([...seen.keys()]).toEqual([]);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.locator(".landing-bar").getByRole("link", { name: "Go Offline" })).toBeVisible();
  });
}

for (const [failure, respond] of [
  ["can't load", (route) => route.abort()],
  ["never gets ready", (route) => route.fulfill({ contentType: "text/javascript", body: "window.grecaptcha = { enterprise: { ready() {} } };" })],
] as [string, Parameters<Page["route"]>[1]][]) {
  test(`an online home whose reCAPTCHA ${failure} says it can't reach the server, and offers offline`, async ({ page }) => {
    const seen = await fakeServer(page);
    await page.route(RECAPTCHA, respond);
    await page.goto(`${PROD}online/`);
    const note = page.getByRole("alert").filter({ hasText: "Can't reach the server right now" });
    await expect(note).toBeVisible({ timeout: 15_000 });
    await expect(note.getByRole("link", { name: "Play Offline Instead" })).toBeVisible();
    expect([...seen.keys()]).toEqual([]);
  });
}

test("an online home that couldn't reach the server drops its note and fills in when the player comes back to it", async ({ page }) => {
  await fakeServer(page);
  await fakeAppCheck(page);
  let down = true;
  await page.route("https://europe-west1-nethack-web-server.cloudfunctions.net/{user,publicApi}", (route) => (down ? route.abort() : route.fallback()));
  await page.goto(`${PROD}online/`);
  const note = page.getByRole("alert").filter({ hasText: "Can't reach the server right now" });
  await expect(note).toBeVisible();
  down = false;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(note).toBeHidden();
  await expect(page.getByText("No one is on the high scores yet")).toBeVisible();
});

test("an online home that lost its connection drops its note when the connection is back", async ({ page, context }) => {
  await fakeServer(page);
  await fakeAppCheck(page);
  await page.goto(`${PROD}online/`);
  await expect(page.getByText("No one is on the high scores yet")).toBeVisible();
  // the account's first answer is in, which would otherwise clear the note on arriving
  await page.getByLabel("Who are you?").fill("Back");
  await expect(page.getByRole("button", { name: /^Play Online/ })).toBeEnabled();
  const note = page.getByRole("alert").filter({ hasText: "Can't reach the server right now" });
  await context.setOffline(true);
  await expect(note).toBeVisible();
  await context.setOffline(false);
  await expect(note).toBeHidden();
});

test("a browser App Check refuses is told why at the online home, and offered offline, before anything goes to the server", async ({ page }) => {
  const seen = await fakeServer(page);
  await fakeRecaptcha(page);
  await exchange(page, () => "refuse");
  await page.goto(`${PROD}online/`);
  const alert = page.getByRole("alert").filter({ hasText: "isn't available" });
  await expect(alert).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/online/");
  await expect.poll(() => new URL(page.url()).search).toBe("");
  expect([...seen.keys()]).toEqual([]);
  await alert.getByRole("link", { name: "Go Offline" }).click();
  await expect(page).toHaveURL(/\/offline\/$/);
});

test("once App Check allows the browser again, a reload of the online home asks again and drops the refusal", async ({ page }) => {
  const seen = await fakeServer(page);
  await fakeRecaptcha(page);
  let answer: "token" | "refuse" = "refuse";
  await exchange(page, () => answer);
  await page.goto(`${PROD}online/`);
  const alert = page.getByRole("alert").filter({ hasText: "isn't available" });
  await expect(alert).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe("");
  answer = "token";
  await page.reload();
  await expect.poll(() => seen.has("functions"), { timeout: 30_000 }).toBe(true);
  await expect(alert).toBeHidden();
});

test("App Check refusing mid-game ends it at the landing page", async ({ page }) => {
  await fakeServer(page);
  await fakeRecaptcha(page);
  let answer: "brief" | "refuse" = "brief";
  await exchange(page, () => answer);
  await startOnlineGame(page);
  answer = "refuse";
  await untilReturned(page, () => page.getByRole("alert").filter({ hasText: "isn't available" }).isVisible());
  // the landing page can show its alert before its own load event, which mustn't count as another
  await page.waitForLoadState("load");
  let loads = 0;
  page.on("load", () => loads++);
  await page.waitForTimeout(3000);
  expect(loads).toBe(0);
});

test("losing touch with App Check mid-game only shows the banner, and the lines follow when it's back", async ({ page }) => {
  const seen = await fakeServer(page);
  await fakeRecaptcha(page);
  let answer: "brief" | "unreachable" = "brief";
  await exchange(page, () => answer);
  await startOnlineGame(page);
  answer = "unreachable";
  const banner = page.getByText("Not connected");
  await untilReturned(page, () => banner.isVisible());
  expect(page.url()).toContain("game=");
  seen.clear();
  answer = "brief";
  await untilReturned(page, async () => seen.has("firestore") && !(await banner.isVisible()));
});

test("a batch refused while holding a token is taken as already there", async ({ page }) => {
  await fakeServer(page);
  await fakeRecaptcha(page);
  await exchange(page, () => "token");
  await page.route("https://firestore.googleapis.com/**", (route) =>
    route.fulfill(
      route.request().method() === "OPTIONS"
        ? { status: 204, headers: cors }
        : { status: 403, json: { error: { code: 403, status: "PERMISSION_DENIED", message: "Missing or insufficient permissions." } }, headers: cors },
    ),
  );
  await startOnlineGame(page);
  await expect(page.getByText(/being played elsewhere/)).toBeVisible({ timeout: 30_000 });
});

test("a dev build doesn't use App Check", async ({ page }) => {
  const appCheck: string[] = [];
  page.on("request", (r) => {
    if (/recaptcha|firebaseappcheck/.test(r.url())) appCheck.push(r.url());
  });
  await page.route(/^http:\/\/127\.0\.0\.1:9299\//, (route) => route.abort());
  await page.goto("/online/");
  await page.getByLabel("Who are you?").fill("Developer");
  const auth = page.waitForRequest(/^http:\/\/127\.0\.0\.1:9299\//);
  await page.getByRole("button", { name: "Play Online" }).click();
  await auth;
  expect(appCheck).toEqual([]);
});
