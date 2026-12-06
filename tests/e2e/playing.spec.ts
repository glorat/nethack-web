import { expect, type Page, test } from "@playwright/test";
import { cors, FAKE_RECAPTCHA, fakeServer, PROD, RECAPTCHA } from "./fake-server";

// the high scores on the home come from the server, so these run on the production build with its answers faked
test.use({ serviceWorkers: "block" });

const MIN = 60 * 1000;
const at = Date.UTC(2026, 11, 6, 12);
const game = (handle: string | null, state: string, seenAgo: number, startedAgo: number) => ({ handle, state, startedAt: at - startedAgo, lastSeenAt: at - seenAgo });
const LIVE = {
  at,
  resolutionMs: 6 * MIN,
  counts: { playing: 2, idle: 2, away: 3 },
  players: 6,
  games: [
    game("Rorschach", "playing", 2 * MIN, 80 * MIN),
    game(null, "playing", 8 * MIN, 25 * MIN),
    game("Grimtooth", "idle", 24 * MIN, 2 * 60 * MIN),
    game(null, "idle", 51 * MIN, 60 * MIN),
    game("Xyzzy", "away", 3 * 60 * MIN, 5 * 60 * MIN),
    // a field added later is left alone
    { ...game(null, "away", 4 * 60 * MIN, 30 * 60 * MIN), turn: 4210 },
  ],
};
const QUIET = { ...LIVE, counts: { playing: 0, idle: 1, away: 3 }, players: 4, games: LIVE.games.slice(3) };
const RESULT = { role: "Val", race: "Hum", gender: "Fem", align: "Neu", deathlev: 9, maxlvl: 12, turns: 4120, death: "killed by a soldier ant" };
const ENTRIES = [{ game: "00000000-0000-4000-8000-000000000001", handle: "Thrud", endedAt: Date.UTC(2026, 10, 27), result: { ...RESULT, points: 28145 } }];

async function answers(page: Page, live: object) {
  await fakeServer(page);
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors }),
  );
  await page.route("https://europe-west1-nethack-web-server.cloudfunctions.net/{user,publicApi}", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS" || request.postDataJSON().data.method !== "leaderboard") return route.fallback();
    return route.fulfill({ json: { result: { entries: ENTRIES } }, headers: cors });
  });
  await page.route(/\/v1\/live\.json$/, (route) => route.fulfill({ json: live }));
}

const highScores = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "High scores" }) });
const bar = (page: Page) => page.getByRole("navigation", { name: "Online" });

test("while someone's playing, the high scores say how many, and lead to the games in progress", async ({ page }) => {
  await answers(page, LIVE);
  await page.goto(`${PROD}online/`);
  await expect(highScores(page).getByText("2 playing now")).toBeVisible();
  await expect(highScores(page)).toContainText("Thrud");
  await expect(bar(page).getByRole("link", { name: "Playing" })).toContainText("●");

  await highScores(page).getByRole("link", { name: "See who" }).click();
  await expect(page).toHaveURL(/\/online\/playing\/$/);
  await expect(page).toHaveTitle("Games in Progress · nethack.app · Online");
  await expect(bar(page).getByRole("link", { name: "Playing" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Games in Progress", level: 1 })).toBeVisible();
  await expect(page.getByText("2 playing · 2 idle · 3 away · 6 players")).toBeVisible();
  const group = (name: string) => page.locator("section").filter({ has: page.getByRole("heading", { name, level: 2 }) }).locator("li");
  await expect(group("Playing")).toHaveCount(2);
  await expect(group("Idle")).toHaveCount(2);
  await expect(group("Away")).toHaveCount(2);
  await expect(group("Playing").nth(0).getByRole("link", { name: "Rorschach" })).toHaveAttribute("href", "/online/players/Rorschach/");
  await expect(group("Playing").nth(0)).toContainText("a few min ago");
  await expect(group("Playing").nth(1)).toContainText("Anonymous");
  await expect(group("Playing").nth(1)).toContainText("8 min ago");
  await expect(group("Playing").nth(0)).toContainText("1 h ago");
  await expect(group("Away").nth(1)).toContainText("a day ago");
  await expect(page.getByText("And 1 more, played longer ago.")).toBeVisible();
});

test("with no one playing, the home says nothing of it, and only the page that was asked for says so", async ({ page }) => {
  await answers(page, QUIET);
  const answered = page.waitForResponse(/\/v1\/live\.json$/);
  await page.goto(`${PROD}online/`);
  await answered;
  await expect(highScores(page)).toContainText("Thrud");
  await expect(highScores(page)).not.toContainText("playing");
  const playing = bar(page).getByRole("link", { name: "Playing" });
  await expect(playing).toHaveText("Playing");

  await playing.click();
  await expect(page).toHaveURL(/\/online\/playing\/$/);
  await expect(page.getByText("No one's playing right now · 1 idle · 3 away · 4 players")).toBeVisible();
});

test("every online page links to the high scores, the games in progress and the firsts, and offline pages don't", async ({ page }) => {
  await answers(page, LIVE);
  await page.goto(`${PROD}online/firsts/`);
  await expect(bar(page).getByRole("link", { name: "Firsts" })).toHaveAttribute("aria-current", "page");
  await bar(page).getByRole("link", { name: "High Scores" }).click();
  await expect(page).toHaveURL(/\/online\/scores\/$/);
  await expect(bar(page).getByRole("link", { name: "High Scores" })).toHaveAttribute("aria-current", "page");
  await expect(bar(page).getByRole("link", { name: "Firsts" })).not.toHaveAttribute("aria-current");

  await page.goto(`${PROD}offline/`);
  await expect(page.getByRole("heading", { name: "Play online" })).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
});

test("when the games in progress can't be had, the home leaves them out and their page says so", async ({ page }) => {
  await answers(page, { ...LIVE, counts: { playing: 1 } });
  const answered = page.waitForResponse(/\/v1\/live\.json$/);
  await page.goto(`${PROD}online/`);
  await answered;
  await expect(highScores(page)).toContainText("Thrud");
  await expect(highScores(page)).not.toContainText("playing now");
  await page.goto(`${PROD}online/playing/`);
  await expect(page.locator("main").getByRole("alert")).toHaveText("Can't reach the server right now. Try again in a moment.");
});
