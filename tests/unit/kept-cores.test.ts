import { afterEach, beforeEach, expect, test, vi } from "vitest";

const RULESET = "nethack-5.0.1";
const fetches: string[] = [];

/** A browser's cache storage holding `held`, that can refuse to keep or to read. */
function storage(held: Map<string, Response>, { refusePut = false, refuseRead = false } = {}) {
  const cache = {
    match: async (key: string) => {
      if (refuseRead) throw new DOMException("unreadable", "UnknownError");
      return held.get(key)?.clone();
    },
    put: async (key: string, response: Response) => {
      if (refusePut) throw new DOMException("full", "QuotaExceededError");
      held.set(key, response);
    },
    keys: async () => [...held.keys()].map((url) => new Request(url)),
  };
  vi.stubGlobal("caches", { open: async () => cache });
}

/** The site, answering the core's files as `answer` says. */
function site(answer: (url: string) => Response | Promise<Response>) {
  vi.stubGlobal("fetch", async (url: string) => {
    fetches.push(url);
    return answer(url);
  });
}
const coreFile = (url: string) => new Response("core", { headers: { "content-type": url.endsWith(".wasm") ? "application/wasm" : "text/javascript" } });
/** A file whose headers come, then the connection drops part way through it. */
const cutOff = (url: string) => {
  const body = new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode("half"));
      c.error(new TypeError("network connection lost"));
    },
  });
  return new Response(body, { headers: coreFile(url).headers });
};

async function core() {
  const { cores } = await import("../../src/kept-cores");
  return cores[RULESET];
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("PROD", true);
  vi.stubGlobal("location", new URL("https://site.test/offline/play/"));
  fetches.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("a core downloaded whole is kept and playable, and isn't downloaded again", async () => {
  const held = new Map<string, Response>();
  storage(held);
  site(coreFile);
  const c = await core();
  expect(await c.ready()).toBe(true);
  expect(c.state).toBe("kept");
  expect(held.size).toBe(2);
  expect(await c.ready()).toBe(true);
  expect(fetches).toHaveLength(2);
});

test("a core cut off part way isn't playable, and nothing of it is kept", async () => {
  const held = new Map<string, Response>();
  storage(held);
  site((url) => (url.endsWith(".wasm") ? cutOff(url) : coreFile(url)));
  const c = await core();
  expect(await c.ready()).toBe(false);
  expect(c.state).toBe("failed");
  expect(held.size).toBe(0);
});

test("the app's page, answered for a file the site hasn't got, isn't taken for the core", async () => {
  storage(new Map());
  site(() => new Response("<!doctype html>", { headers: { "content-type": "text/html" } }));
  const c = await core();
  expect(await c.ready()).toBe(false);
  expect(c.state).toBe("failed");
});

test("a core the browser won't keep still plays while connected, and says so", async () => {
  storage(new Map(), { refusePut: true });
  site(coreFile);
  const c = await core();
  expect(await c.ready()).toBe(true);
  expect(c.state).toBe("unkept");
});

test("a cache the browser can't read is no reason not to play: the core comes from the site", async () => {
  storage(new Map(), { refuseRead: true });
  site(coreFile);
  const c = await core();
  expect(await c.ready()).toBe(true);
  expect(fetches).toHaveLength(2);
});

test("a game and a Download asking at once share one download", async () => {
  storage(new Map());
  site(coreFile);
  const c = await core();
  expect(await Promise.all([c.ready(), c.ready(), c.fetch()])).toEqual([true, true, undefined]);
  expect(fetches).toHaveLength(2);
});

test("looking finds a kept core, or its absence, without downloading; one kept by an older version is downloaded again", async () => {
  const held = new Map<string, Response>();
  storage(held);
  site(coreFile);
  const c = await core();
  await c.look();
  expect(c.state).toBe("absent");
  expect(fetches).toHaveLength(0);

  held.set(`https://site.test/cores/${RULESET}/nethack-0123456789abcdef.wasm`, coreFile(".wasm"));
  await c.look();
  expect(c.state).toBe("kept");
  expect(fetches).toHaveLength(2);
  // the older copy stays, for a tab still open on that version
  expect(held.size).toBe(3);
});
