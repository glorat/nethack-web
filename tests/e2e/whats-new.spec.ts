import { expect, type Page, test } from "@playwright/test";
import { cors, FAKE_RECAPTCHA, fakeServer, PROD, RECAPTCHA } from "./fake-server";
import { readFileSync } from "node:fs";
import { parse } from "yaml";

const NEWS = parse(readFileSync(new URL("../../src/online/whats-new.yaml", import.meta.url), "utf8")) as { date: string; changes: string[] }[];

// the online home needs the server, so these run on the production build with its answers faked
test.use({ serviceWorkers: "block" });

async function answers(page: Page) {
  await fakeServer(page);
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors }),
  );
}

const notice = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "What's new" }) });
const seen = (page: Page) => page.evaluate(() => localStorage.getItem("nethack.whatsNewSeen"));

test("a first visit shows nothing new, and the next visit doesn't either", async ({ page }) => {
  await answers(page);
  await page.goto(`${PROD}online/`);
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  expect(await seen(page)).toBe(NEWS[0].date);
  await page.reload();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test("a returning player sees the newest changes until they close them, and again once something newer comes", async ({ page }) => {
  await answers(page);
  await page.addInitScript(() => localStorage.setItem("nethack-web.lastMode", "online"));
  await page.goto(`${PROD}online/`);
  await expect(notice(page).getByRole("listitem")).toHaveText(NEWS[0].changes);

  await notice(page).getByRole("button", { name: "Close What's new" }).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Who are you?" })).toBeFocused();
  expect(await seen(page)).toBe(NEWS[0].date);
  await page.reload();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem("nethack.whatsNewSeen", "2000-01-01"));
  await page.reload();
  await expect(notice(page).getByRole("listitem")).toHaveText(NEWS[0].changes);
});

test("every change is on its own page, from the notice and from the online footer only", async ({ page }) => {
  await answers(page);
  await page.addInitScript(() => localStorage.setItem("nethack-web.lastMode", "online"));
  await page.goto(`${PROD}online/`);
  await notice(page).getByRole("link", { name: "See all" }).click();
  await expect(page).toHaveURL(/\/online\/news\/$/);
  await expect(page).toHaveTitle("What's New · nethack.app · Online");
  await expect(page.getByRole("heading", { name: "What's New", level: 1 })).toBeVisible();
  await expect(page.locator("main li")).toHaveCount(NEWS.reduce((n, g) => n + g.changes.length, 0));
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "What's New" })).toBeVisible();

  await page.goto(`${PROD}offline/`);
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Terms of Use" })).toBeVisible();
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "What's New" })).toHaveCount(0);
  await expect(notice(page)).toHaveCount(0);
});
