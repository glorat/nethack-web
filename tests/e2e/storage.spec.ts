import { expect, type Page, test } from "@playwright/test";

// built, but not in RULESETS, so it shows how a second ruleset's games are kept
const OTHER = "nethack-5.0.1";

/** Loads a ruleset's core on its /save, reads `file` there, and writes `write` to it if given, as a game would. */
const onCore = (page: Page, ruleset: string, file: string, write?: string) =>
  page.evaluate(
    async ({ ruleset, file, write }) => {
      const { mountSave } = await import(/* @vite-ignore */ "/src/worker/save-dir.ts");
      const base = new URL(`/cores/${ruleset}/`, location.href).href;
      const { default: create } = await import(/* @vite-ignore */ `${base}nethack.js`);
      const m = await create({ ruleset, noInitialRun: true, locateFile: (p: string) => base + p, preRun: [mountSave] });
      const sync = (populate: boolean) => new Promise<void>((resolve, reject) => m.FS.syncfs(populate, (e: unknown) => (e ? reject(e) : resolve())));
      await sync(true);
      const seen = m.FS.analyzePath(`/save/${file}`).exists ? (m.FS.readFile(`/save/${file}`, { encoding: "utf8" }) as string) : null;
      if (write !== undefined) {
        m.FS.writeFile(`/save/${file}`, write);
        await sync(false);
      }
      return seen;
    },
    { ruleset, file, write },
  );

const databases = (page: Page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));

test("each ruleset's core keeps its games in a database of its own, the legacy one where games always were", async ({ page }) => {
  await page.goto("/offline/");
  const file = `0Kept${Date.now() % 100000}`;
  expect(await onCore(page, "nethack-5.0.0", file, "legacy")).toBeNull();
  expect(await onCore(page, OTHER, file)).toBeNull();
  expect(await onCore(page, OTHER, file, "other")).toBeNull();
  await page.reload();
  expect(await onCore(page, "nethack-5.0.0", file)).toBe("legacy");
  expect(await onCore(page, OTHER, file)).toBe("other");
  expect(await databases(page)).toEqual(expect.arrayContaining(["/save", `/save@${OTHER}`]));
});
