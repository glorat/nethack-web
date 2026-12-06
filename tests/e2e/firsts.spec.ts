import { expect, test } from "@playwright/test";

const game = "00000000-0000-4000-8000-000000000001";
const FIRSTS = {
  firsts: [
    { id: "ascended", name: "Ascended", description: "Ascended to demigodhood", group: "The Amulet", first: null },
    { id: "entered-mines", name: "Into the Mines", description: "Entered the Gnomish Mines", group: "The Dungeon", first: { handle: "Thrud", game, at: Date.UTC(2026, 11, 3), turn: 1342 } },
    { id: "died-newt", name: "Newt Fodder", description: "Was killed by a newt", group: "Famous Deaths", first: { handle: "kestrel", game, at: Date.UTC(2026, 11, 4), turn: 12 } },
  ],
  hiddenUnclaimed: 20,
};

test("the firsts page lists who first earned each achievement, what's unclaimed, and how many hidden ones are left", async ({ page }) => {
  await page.route(/\/v1\/firsts\.json$/, (route) => route.fulfill({ json: FIRSTS }));
  await page.route(/\/v1\/leaderboard\.json$/, (route) => route.fulfill({ json: { entries: [] } }));
  await page.goto("/online/firsts/");
  await expect(page).toHaveTitle("Firsts · nethack.app · Online");
  await expect(page.getByRole("heading", { name: "Firsts", level: 1 })).toBeVisible();
  await expect(page.getByText("2 of 23 claimed")).toBeVisible();
  const rows = page.locator(".achievements li");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Ascended");
  await expect(rows.nth(0)).toContainText("Unclaimed");
  await expect(rows.nth(1).getByRole("link", { name: "Thrud" })).toHaveAttribute("href", "/online/players/Thrud/");
  await expect(rows.nth(1)).toContainText("turn 1,342");
  await expect(rows.nth(1).getByRole("link", { name: "this game" })).toHaveAttribute("href", /^\/g\//);
  await expect(rows.nth(2)).toContainText("Newt Fodder");
  await expect(page.getByText("And 20 hidden ones, named once someone earns it.")).toBeVisible();
  // and the way to it from the high scores
  await page.getByRole("link", { name: "All High Scores" }).click();
  await page.locator("main").getByRole("link", { name: "Firsts" }).click();
  await expect(page.getByRole("heading", { name: "Firsts", level: 1 })).toBeVisible();
});

test("the firsts page says it can't show them when the answer isn't the list it expects", async ({ page }) => {
  await page.route(/\/v1\/firsts\.json$/, (route) => route.fulfill({ json: { firsts: [{ name: "Ascended", first: { handle: "Thrud" } }], hiddenUnclaimed: 0 } }));
  await page.goto("/online/firsts/");
  await expect(page.locator("main .frame").getByRole("alert")).toHaveText("Can't reach the server right now. Try again in a moment.");
});

test("the firsts page says so when the server can't be reached", async ({ page }) => {
  await page.route(/\/v1\/firsts\.json$/, (route) => route.fulfill({ status: 500, body: "" }));
  await page.goto("/online/firsts/");
  await expect(page.locator("main .frame").getByRole("alert")).toHaveText("Can't reach the server right now. Try again in a moment.");
});
