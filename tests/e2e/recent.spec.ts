import { expect, type Page, test } from "@playwright/test";
import { cors, fakeAppCheck, fakeServer, PROD } from "./fake-server";

// the home's lists come from the server, so these run on the production build with its answers faked
test.use({ serviceWorkers: "block" });

const MIN = 60 * 1000;
const now = Date.UTC(2026, 11, 19, 12);
const RESULT = { role: "Val", race: "Hum", gender: "Fem", align: "Neu", deathlev: 9, maxlvl: 12, turns: 4120, death: "killed by a soldier ant" };
const ended = (n: number, handle: string | null, endedAgo: number, result: object = {}) => ({
  game: `00000000-0000-4000-8000-00000000000${n}`,
  handle,
  endedAt: now - endedAgo,
  result: { ...RESULT, points: 1000 + n, ...result },
});
const RECENT = [
  ended(1, "Thrud", 30 * 1000),
  ended(2, null, 12 * MIN, { role: "Wiz", race: "Elf", death: "ascended", turns: 51200 }),
  ended(3, "Grimtooth", 3 * 60 * MIN),
  ended(4, null, 26 * 60 * MIN),
  ended(5, "Xyzzy", 3 * 24 * 60 * MIN),
  ended(6, "Rorschach", 4 * 24 * 60 * MIN),
];

async function answers(page: Page, recent: object) {
  // how long ago is the server's to say, whatever the device's clock
  await page.clock.setFixedTime(now + 5 * 24 * 60 * MIN);
  await fakeServer(page);
  await fakeAppCheck(page);
  await page.route("https://europe-west1-nethack-web-server.cloudfunctions.net/{user,publicApi}", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS" || request.postDataJSON().data.method !== "leaderboard") return route.fallback();
    return route.fulfill({ json: { result: { entries: [RECENT[0]] } }, headers: cors });
  });
  await page.route(/\/v1\/live\.json$/, (route) => route.fulfill({ json: { at: now, resolutionMs: 6 * MIN, games: [] } }));
  await page.route(/\/v1\/recent\.json$/, (route) => route.fulfill({ json: recent }));
}

const panel = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Recent games" }) });
const highScores = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "High scores" }) });
const bar = (page: Page) => page.getByRole("navigation", { name: "Online" });

test("the home shows the five games finished last, as the high scores show games, and leads to all of them", async ({ page }) => {
  await answers(page, { at: now, entries: RECENT });
  await page.goto(`${PROD}online/`);
  const rows = panel(page).locator("li");
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toContainText("1,001");
  await expect(rows.nth(0)).toContainText("Thrud (Val-Hum): killed by a soldier ant, turn 4,120");
  await expect(rows.nth(0)).toContainText("just now");
  await expect(rows.nth(0).getByRole("link", { name: "Thrud" })).toHaveAttribute("href", "/online/players/Thrud/");
  await expect(rows.nth(1)).toContainText("Anonymous (Wiz-Elf): ascended, turn 51,200");
  await expect(rows.nth(1)).toContainText("12 min ago");
  await expect(rows.nth(2)).toContainText("3 h ago");
  await expect(rows.nth(3)).toContainText("a day ago");
  await expect(panel(page)).not.toContainText("Rorschach");

  await panel(page).getByRole("link", { name: "All Recent Games" }).click();
  await expect(page).toHaveURL(/\/online\/recent\/$/);
  await expect(page).toHaveTitle("Recent Games · nethack.app · Online");
  await expect(bar(page).getByRole("link", { name: "Recent Games" })).toHaveAttribute("aria-current", "page");
  const table = page.locator("main tbody tr");
  await expect(table).toHaveCount(6);
  await expect(table.nth(5)).toContainText("Rorschach");
  await expect(table.nth(5)).toContainText("4 days ago");
  await expect(page.getByRole("columnheader", { name: "No", exact: true })).toHaveCount(0);
});

test("with no recent games, the home leaves them out and their page says so", async ({ page }) => {
  await answers(page, { at: now, entries: [] });
  const answered = page.waitForResponse(/\/v1\/recent\.json$/);
  await page.goto(`${PROD}online/`);
  await answered;
  await page.waitForLoadState("networkidle");
  await expect(highScores(page)).toContainText("Thrud");
  await expect(panel(page)).toHaveCount(0);
  await page.goto(`${PROD}online/recent/`);
  await expect(page.locator("main")).toContainText("No one has finished a game yet.");
});

test("when the recent games can't be had, the home leaves them out and their page says so", async ({ page }) => {
  await answers(page, { error: "no list" });
  // the failure has been taken in once the page says so in its console
  const failed = page.waitForEvent("console", (message) => message.text().includes("couldn't load the recent games"));
  await page.goto(`${PROD}online/`);
  await failed;
  await expect(highScores(page)).toContainText("Thrud");
  await expect(panel(page)).toHaveCount(0);
  await page.goto(`${PROD}online/recent/`);
  await expect(page.locator("main").getByRole("alert")).toHaveText("Can't reach the server right now. Try again in a moment.");
});
