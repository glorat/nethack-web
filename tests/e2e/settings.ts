import type { Locator, Page } from "@playwright/test";

/** Opens the game page's Settings panel from the Game menu, on a tab. */
export async function openSettings(page: Page, tab: "Sound" | "Display" | "Help" | "NetHack Options"): Promise<Locator> {
  await page.getByRole("menubar").getByRole("menuitem", { name: "Game" }).click();
  await page.getByRole("menu", { name: "Game" }).getByRole("menuitem", { name: "Settings…" }).click();
  const panel = page.getByRole("dialog", { name: "Settings" });
  await panel.getByRole("tab", { name: tab }).click();
  return panel;
}
