import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { parse } from "yaml";
import { fakeAppCheck, fakeServer, PROD } from "./fake-server";

const NEWS = parse(readFileSync(new URL("../../src/online/whats-new.yaml", import.meta.url), "utf8")) as { date: string; changes: string[] }[];

// the online home needs the server, so this runs on the production build with its answers faked
test.use({ serviceWorkers: "block" });

const notice = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "What's new" }) });
const home = async (page: Page) => {
  await page.goto(`${PROD}online/`);
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
};

test("what's new shows a returning player the newest changes until closed, and again once something newer comes, but nothing on a first visit", async ({ page }) => {
  await fakeServer(page);
  await fakeAppCheck(page);
  await home(page);
  await expect(notice(page)).toHaveCount(0);

  // as a player from before what's new was kept
  await page.evaluate(() => localStorage.removeItem("nethack.whatsNewSeen"));
  await home(page);
  await expect(notice(page).getByRole("listitem")).toHaveText(NEWS[0].changes);
  await notice(page).getByRole("button", { name: "Close What's new" }).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Who are you?" })).toBeFocused();
  await home(page);
  await expect(notice(page)).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem("nethack.whatsNewSeen", "2000-01-01"));
  await home(page);
  await notice(page).getByRole("link", { name: "See all" }).click();
  await expect(page).toHaveTitle("What's New · nethack.app · Online");
  await expect(page.locator("main li")).toHaveCount(NEWS.reduce((n, g) => n + g.changes.length, 0));
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "What's New" })).toBeVisible();
});
