import { expect, test } from "vitest";
import { CoreDownloads, type CoreState, type CoreStore } from "../../src/port/core-download";
import type { Ruleset } from "../../src/port/rulesets";

const CORE: Ruleset = "nethack-5.0.1";
const OTHER: Ruleset = "nethack-5.0.0";

/** A store whose cache holds `kept`, and whose fetches wait until the test lets them go. */
function setUp({ kept = [] as string[], controlled = true, unreadable = false } = {}) {
  const fetches: { url: string; arrived: (bytes: number) => void; finish: () => void; fail: () => void }[] = [];
  const store: CoreStore = {
    controlled: () => controlled,
    kept: async (urls) => {
      if (unreadable) throw new Error("unreadable");
      return urls.every((u) => kept.includes(u));
    },
    fetch: (url, arrived) =>
      new Promise<void>((resolve, reject) => fetches.push({ url, arrived, finish: resolve, fail: () => reject(new Error("failed")) })),
  };
  const seen: CoreState[] = [];
  const downloads = new CoreDownloads(
    store,
    (r) => [
      { url: `${r}/nethack.js`, bytes: 100 },
      { url: `${r}/nethack.wasm`, bytes: 900 },
    ],
    (r, s) => r === CORE && seen.push(s),
  );
  return { downloads, fetches, seen, take: () => (controlled = true) };
}

const settled = () => new Promise((resolve) => setTimeout(resolve));

test("a core in the cache is kept, and ready, with nothing fetched", async () => {
  const { downloads, fetches, seen } = setUp({ kept: [`${CORE}/nethack.js`, `${CORE}/nethack.wasm`] });
  expect(await downloads.ask(CORE)).toBe(true);
  expect(seen).toEqual([{ stage: "checking" }, { stage: "kept" }]);
  expect(fetches).toEqual([]);
});

test("a core not in the cache, or only half there, downloads both its files, counting the bytes against its size, and is then kept", async () => {
  const { downloads, fetches, seen } = setUp({ kept: [`${CORE}/nethack.js`] });
  let ready: boolean | null = null;
  void downloads.ask(CORE).then((r) => (ready = r));
  await settled();
  expect(seen).toEqual([{ stage: "checking" }, { stage: "absent" }, { stage: "downloading", done: 0, total: 1000 }]);
  expect(fetches.map((f) => f.url)).toEqual([`${CORE}/nethack.js`, `${CORE}/nethack.wasm`]);
  fetches[1].arrived(400);
  // more than the size it was built at counts as all of it
  fetches[0].arrived(150);
  expect(downloads.state(CORE)).toEqual({ stage: "downloading", done: 500, total: 1000 });
  fetches[0].finish();
  await settled();
  expect(ready).toBeNull();
  fetches[1].finish();
  await settled();
  expect(ready).toBe(true);
  expect(downloads.state(CORE)).toEqual({ stage: "kept" });
});

test("a download that fails stays failed, and asking again fetches nothing more", async () => {
  const { downloads, fetches } = setUp();
  const ready = downloads.ask(CORE);
  await settled();
  fetches[1].fail();
  expect(await ready).toBe(false);
  // the other file still coming in changes nothing
  fetches[0].arrived(50);
  fetches[0].finish();
  await settled();
  expect(downloads.state(CORE)).toEqual({ stage: "failed" });
  expect(await downloads.ask(CORE)).toBe(false);
  expect(fetches).toHaveLength(2);
});

test("a cache that can't be read fails the core, rather than leaving it waiting", async () => {
  const { downloads, fetches, seen } = setUp({ unreadable: true });
  expect(await downloads.ask(CORE)).toBe(false);
  expect(seen.at(-1)).toEqual({ stage: "failed" });
  expect(fetches).toEqual([]);
});

test("asking for a core that's downloading or kept starts nothing new, and every asker hears when it's in", async () => {
  const { downloads, fetches } = setUp();
  const first = downloads.ask(CORE);
  await settled();
  const second = downloads.ask(CORE);
  await settled();
  expect(fetches).toHaveLength(2);
  for (const f of fetches) f.finish();
  expect(await Promise.all([first, second])).toEqual([true, true]);
  expect(await downloads.ask(CORE)).toBe(true);
  expect(fetches).toHaveLength(2);
});

test("each core has its own download, which one failing leaves alone", async () => {
  const { downloads, fetches } = setUp();
  const core = downloads.ask(CORE);
  const other = downloads.ask(OTHER);
  await settled();
  fetches.find((f) => f.url.startsWith(CORE))!.fail();
  for (const f of fetches.filter((f) => f.url.startsWith(OTHER))) f.finish();
  expect(await Promise.all([core, other])).toEqual([false, true]);
});

test("with no service worker, every core is ready at once and nothing is fetched, until one takes over and gets those asked for", async () => {
  const { downloads, fetches, take } = setUp({ controlled: false });
  expect(await downloads.ask(CORE)).toBe(true);
  expect(downloads.state(CORE)).toBeNull();
  expect(fetches).toEqual([]);
  take();
  downloads.controlTaken();
  await settled();
  expect(downloads.state(CORE)).toEqual({ stage: "downloading", done: 0, total: 1000 });
  expect(fetches).toHaveLength(2);
});
