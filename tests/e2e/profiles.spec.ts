import { expect, type Page, test } from "@playwright/test";

const game = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RESULT = { role: "Val", race: "Hum", gender: "Fem", align: "Neu", deathlev: 9, maxlvl: 12 };
const at = (d: number) => Date.UTC(2026, 10, d, 12);
const THRUD = {
  handle: "Thrud",
  games: 3,
  ascensions: 1,
  since: at(4),
  progress: [
    [at(4), 120],
    [at(19), 412770],
    [at(27), 2814520],
  ],
  top: [
    { game: game(1), endedAt: at(27), result: { ...RESULT, points: 2814520, turns: 41208, death: "ascended" } },
    { game: game(2), endedAt: at(19), result: { ...RESULT, race: "Dwa", points: 412770, turns: 21876, death: "killed by a soldier ant" } },
    { game: game(3), endedAt: at(4), result: { ...RESULT, points: 120, turns: 310, death: "killed by a jackal" } },
  ],
  achievements: [
    { id: "entered-mines", name: "Into the Mines", description: "Entered the Gnomish Mines", group: "The Dungeon", at: at(4), game: game(3), turn: 242 },
    { id: "ascended", name: "Ascended", description: "Ascended to demigodhood", group: "The Amulet", at: at(27), game: game(1), turn: 41208 },
  ],
};

/** The server's public answers, as the Pages Function passes them through; none reach the network here. */
async function publicData(page: Page) {
  await page.route(/\/v1\/leaderboard\.json$/, (route) => route.fulfill({ json: { entries: [{ game: game(1), handle: "Thrud", endedAt: at(27), result: THRUD.top[0].result }] } }));
  await page.route(/\/v1\/players\/[^/]+\.json$/, (route) =>
    new URL(route.request().url()).pathname.toLowerCase() === "/v1/players/thrud.json" ? route.fulfill({ json: THRUD }) : route.fulfill({ status: 404, json: { error: "not found" } }),
  );
}

test("a handle on the high scores leads to the player's profile: their record, progress, best games and what they've earned", async ({ page }) => {
  await publicData(page);
  await page.goto("/online/scores/");
  await page.evaluate(() => ((window as { stayed?: boolean }).stayed = true));
  await page.locator(".scores").getByRole("link", { name: "Thrud", exact: true }).click();
  await expect(page).toHaveURL(/\/online\/players\/Thrud\/$/);
  await expect(page).toHaveTitle("Thrud · nethack.app · Online");
  expect(await page.evaluate(() => (window as { stayed?: boolean }).stayed)).toBe(true);

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Thrud");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Playing since");
  const summary = page.locator(".summary");
  await expect(summary).toContainText("Games scored3");
  await expect(summary).toContainText("Ascensions1");
  await expect(summary).toContainText("Best2,814,520");
  await expect(summary).toContainText("Achievements2");
  // a dot for each scored game, the ascension marked
  await expect(page.getByRole("img", { name: /Thrud's 3 scored games/ })).toBeVisible();
  await expect(page.locator(".chart circle")).toHaveCount(3);
  await expect(page.locator(".chart circle.won")).toHaveCount(1);
  const rows = page.locator(".scores tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("2,814,520");
  await expect(rows.first().getByRole("link", { name: "ascended" })).toHaveAttribute("href", /^\/g\//);
  // earned achievements under their groups, each linked to the game that earned it
  const earned = page.getByRole("region", { name: "Achievements" });
  await expect(earned.getByRole("heading", { level: 3 })).toHaveText(["The Dungeon", "The Amulet"]);
  await expect(earned.locator("li")).toHaveText([/Into the Mines/, /Ascended/]);
  await expect(earned.locator("li").first().getByRole("link", { name: "this game" })).toHaveAttribute("href", /^\/g\//);

  // Back returns to the high scores
  await page.goBack();
  await expect(page).toHaveURL(/\/online\/scores\/$/);
});

test("a profile is found by its handle in any case, and a handle no one holds has none", async ({ page }) => {
  await publicData(page);
  await page.goto("/online/players/thrud/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Thrud");
  await page.goto("/online/players/Nobodyhere/");
  await expect(page.getByText("There's no player by that name.")).toBeVisible();
  await page.goto("/offline/players/Thrud/");
  await expect(page.getByText("There's nothing at this address.")).toBeVisible();
});

test("moving on to another profile before the first has loaded shows only the one at the address", async ({ page }) => {
  const kestrel = { ...THRUD, handle: "kestrel", games: 1, ascensions: 0, progress: [THRUD.progress[0]], top: [THRUD.top[2]], achievements: [] };
  await page.route(/\/v1\/leaderboard\.json$/, (route) =>
    route.fulfill({
      json: {
        entries: [
          { game: game(1), handle: "Thrud", result: THRUD.top[0].result },
          { game: game(3), handle: "kestrel", result: THRUD.top[2].result },
        ],
      },
    }),
  );
  await page.route(/\/v1\/players\/Thrud\.json$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ json: THRUD });
  });
  await page.route(/\/v1\/players\/kestrel\.json$/, (route) => route.fulfill({ json: kestrel }));
  await page.goto("/online/scores/");
  await page.locator(".scores").getByRole("link", { name: "Thrud", exact: true }).click();
  await expect(page).toHaveURL(/\/online\/players\/Thrud\/$/);
  // straight on to another profile, as a link on this one would, while Thrud's is still loading
  await page.evaluate(() => {
    const link = Object.assign(document.createElement("a"), { href: "/online/players/kestrel/", textContent: "kestrel" });
    document.querySelector("main")!.append(link);
    link.click();
  });
  await expect(page).toHaveURL(/\/online\/players\/kestrel\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("kestrel");
  // Thrud's answer arrives, and changes nothing
  await page.waitForTimeout(2000);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("kestrel");
  await expect(page).toHaveTitle("kestrel · nethack.app · Online");
});
