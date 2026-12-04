import { expect, type Page, test } from "@playwright/test";

const game = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RESULT = { role: "Val", race: "Hum", gender: "Fem", align: "Neu", deathlev: 9, maxlvl: 12 };
const BOARDS: Record<string, object[]> = {
  "leaderboard.json": [
    { game: game(1), handle: "Thrud", endedAt: Date.UTC(2026, 10, 27), result: { ...RESULT, points: 2814520, turns: 41208, death: "ascended" } },
    { game: game(2), handle: null, endedAt: Date.UTC(2026, 10, 21), result: { ...RESULT, role: "Arc", race: "Gno", points: 301455, turns: 19640, death: "killed by Medusa" } },
  ],
  "leaderboard/month.json": [
    { game: game(3), handle: "kestrel", endedAt: Date.UTC(2026, 10, 14), result: { ...RESULT, role: "Pri", race: "Elf", points: 1102340, turns: 38822, death: "killed by a master mind flayer" } },
  ],
  "leaderboard/today.json": [],
};

/** The server's public boards, as the Pages Function passes them through; none reach the network here. */
async function boards(page: Page) {
  await page.route(/\/v1\/leaderboard(\/(month|today))?\.json$/, (route) => {
    const file = new URL(route.request().url()).pathname.replace("/v1/", "");
    return route.fulfill({ json: { entries: BOARDS[file] } });
  });
}

test("the high scores page shows each period's board, and its tabs move between them in place", async ({ page }) => {
  await boards(page);
  await page.goto("/online/scores/");
  await expect(page).toHaveTitle("High Scores · nethack.app · Online");
  await expect(page.getByRole("heading", { name: "High Scores" })).toBeVisible();
  const rows = page.locator(".scores tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("2,814,520");
  await expect(rows.nth(0)).toContainText("Thrud");
  await expect(rows.nth(0).getByRole("link", { name: "ascended" })).toHaveAttribute("href", /^\/g\//);
  await expect(rows.nth(1)).toContainText("Anonymous");
  await expect(rows.nth(1)).toContainText("Arc-Gno");
  // the boards' days are UTC, and so are their dates
  await expect(page.locator(".scores thead")).toContainText("Ended, UTC");
  await expect(rows.nth(0)).toContainText(new Date(Date.UTC(2026, 10, 27)).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" }));
  // a visible way back to play, for anyone who came straight here
  await expect(page.locator(".landing-bar").getByRole("link", { name: "Play", exact: true })).toHaveAttribute("href", "/online/");
  const periods = page.getByRole("navigation", { name: "Period" });
  await expect(periods.getByRole("link", { name: "All Time" })).toHaveAttribute("aria-current", "page");

  // each tab is an address of its own, reached without loading another page
  await page.evaluate(() => ((window as { stayed?: boolean }).stayed = true));
  await periods.getByRole("link", { name: "This Month" }).click();
  await expect(page).toHaveURL(/\/online\/scores\/\?when=month$/);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("kestrel");
  await expect(page.getByText(/^Games that ended since .*, midnight UTC\.$/)).toBeVisible();
  await periods.getByRole("link", { name: "Today" }).click();
  await expect(page.getByText("No one has finished a game today yet.")).toBeVisible();
  await expect(page.getByText(/^Games that ended since midnight UTC, which was .+ your time\.$/)).toBeVisible();
  expect(await page.evaluate(() => (window as { stayed?: boolean }).stayed)).toBe(true);

  // Back returns to the period before, and the address opens it again
  await page.goBack();
  await expect(rows.first()).toContainText("kestrel");
  await page.reload();
  await expect(rows.first()).toContainText("kestrel");

  // the wordmark leads home, in place too
  await page.evaluate(() => ((window as { stayed?: boolean }).stayed = true));
  await page.getByRole("link", { name: "nethack.app" }).click();
  await expect(page).toHaveURL(/\/online\/$/);
  await expect(page.getByRole("heading", { name: /Welcome to NetHack!/ })).toBeVisible();
  expect(await page.evaluate(() => (window as { stayed?: boolean }).stayed)).toBe(true);
});

test("the high scores page says so when the server can't be reached", async ({ page }) => {
  await page.route(/\/v1\/leaderboard\.json$/, (route) => route.fulfill({ status: 500, json: { error: "failed" } }));
  await page.goto("/online/scores/");
  await expect(page.getByRole("region", { name: "All time" }).getByRole("alert")).toHaveText("Can't reach the server right now. Try again in a moment.");
});

test("a high scores page opened directly doesn't hold off a new version, as a game page does", async ({ page }) => {
  await page.route(/\/v1\/leaderboard\.json$/, (route) => route.fulfill({ json: { entries: [] } }));
  await page.goto("/online/scores/");
  await expect(page.getByText("No one is on the high scores yet.", { exact: false })).toBeVisible();
  expect(await page.evaluate(async () => (await navigator.locks.query()).held?.map((lock) => lock.name) ?? [])).not.toContain("nethack-page");
});

test("offline has no high scores page", async ({ page }) => {
  await page.goto("/offline/scores/");
  await expect(page.getByText("There's nothing at this address.")).toBeVisible();
});

test("a board that's slow to come says it's coming, and one that's quick doesn't flash a placeholder", async ({ page }) => {
  // the page's timers run only as the test moves the clock on
  await page.clock.install();
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/v1\/leaderboard\.json$/, async (route) => {
    await held;
    await route.fulfill({ json: { entries: BOARDS["leaderboard.json"] } });
  });
  await page.goto("/online/scores/");
  await expect(page.getByRole("heading", { name: "High Scores" })).toBeVisible();
  await expect(page.getByText("Loading…")).toHaveCount(0);
  await page.clock.runFor(1000);
  await expect(page.getByRole("status").filter({ hasText: "Loading…" })).toBeVisible();
  release();
  await expect(page.locator(".scores tbody tr")).toHaveCount(2);
  await expect(page.getByText("Loading…")).toHaveCount(0);

  // answered before any time has passed, and then a while later still nothing says it's coming
  await page.unroute(/\/v1\/leaderboard\.json$/);
  await boards(page);
  await page.goto("/online/scores/?when=month");
  await expect(page.locator(".scores tbody tr")).toHaveCount(1);
  await page.clock.runFor(1000);
  await expect(page.getByText("Loading…")).toHaveCount(0);
});

test("a board seen before shows at once on the next visit, while it's asked for again", async ({ page }) => {
  await boards(page);
  await page.goto("/online/scores/");
  await expect(page.locator(".scores tbody tr")).toHaveCount(2);

  await page.unroute(/\/v1\/leaderboard(\/(month|today))?\.json$/);
  let asked = false;
  await page.route(/\/v1\/leaderboard\.json$/, () => {
    asked = true;
    // never answered, as if the server were slow
  });
  await page.reload();
  await expect(page.locator(".scores tbody tr")).toHaveCount(2);
  await expect(page.locator(".scores tbody tr").first()).toContainText("Thrud");
  await expect.poll(() => asked).toBe(true);
});

test("a board that comes after its tab was left is kept as its own period's, not the tab shown", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let allAnswered = false;
  await page.route(/\/v1\/leaderboard(\/(month|today))?\.json$/, async (route) => {
    const file = new URL(route.request().url()).pathname.replace("/v1/", "");
    if (file === "leaderboard.json") {
      await held;
      allAnswered = true;
    }
    return route.fulfill({ json: { entries: BOARDS[file] } });
  });
  await page.goto("/online/scores/");
  await page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: "This Month" }).click();
  await expect(page.locator(".scores tbody tr")).toHaveCount(1);
  release();
  await expect.poll(() => allAnswered).toBe(true);

  // this month asked again and not answered: what shows is this month's last copy
  await page.unroute(/\/v1\/leaderboard(\/(month|today))?\.json$/);
  await page.route(/\/v1\/leaderboard\/month\.json$/, () => {});
  await page.reload();
  await expect(page.locator(".scores tbody tr")).toHaveCount(1);
  await expect(page.locator(".scores tbody tr").first()).toContainText("kestrel");
});
