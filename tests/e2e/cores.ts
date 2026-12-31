import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

/** A ruleset's core files in the production build, as addresses from the site's root. */
export const coreFiles = (ruleset: string) =>
  (JSON.parse(/const CORE_FILES = (\[.*?\]);/.exec(readFileSync("dist/sw.js", "utf8"))![1]) as string[]).filter((f) => f.startsWith(`./cores/${ruleset}/`)).map((f) => f.slice(1));

/** The addresses of the cores the worker keeps, in any of its caches; null while the page is going. */
export const keptCores = (page: Page) =>
  page
    .evaluate(async () => {
      const kept = await Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname)));
      return kept.flat().filter((path) => /^\/cores\/[^/]+\/nethack\./.test(path)).sort();
    })
    .catch(() => null);
