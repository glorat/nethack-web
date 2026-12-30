// Service worker for offline play. The build prepends PRECACHE (every file
// the game needs but the cores, relative to this script), PRECACHE_BYTES (each one's size),
// ON_USE (files kept only once used), VERSION (a hash of them), HOST_PATHS
// (where the host's Pages Functions answer), CORE_FILES (this version's core files, which pages keep) and
// KEPT (the cache kept from one version to the next, as its files are only fetched when used).
/* global PRECACHE, PRECACHE_BYTES, ON_USE, VERSION, HOST_PATHS, CORE_FILES, KEPT */

const CACHE = `nethack-${VERSION}`;
const ON_USE_PATHS = new Set(ON_USE.map((path) => new URL(path, self.location).pathname));
// src/kept-cores.ts keeps these in KEPT, and is the only code that does: named by their contents, a kept copy is never stale
const CORE_PATHS = new Set(CORE_FILES.map((path) => new URL(path, self.location).pathname));

const PROGRESS_MS = 250;
/** How much of this version has arrived, for a page that asks after the download began. */
const download = { done: 0, total: PRECACHE_BYTES.reduce((sum, bytes) => sum + bytes, 0) };
let downloading = false;

self.addEventListener("install", (event) => {
  event.waitUntil(precache());
});

/** Every file the game needs but the cores, in this version's cache, telling the pages how far it's got. Fails as a whole if any file does. */
async function precache() {
  downloading = true;
  const cache = await caches.open(CACHE);
  const stop = new AbortController();
  const arrived = PRECACHE_BYTES.map(() => 0);
  let told = 0;
  const count = (i, bytes) => {
    // a file's size at build time caps its share, so the total is reached only once every file is in
    const before = arrived[i];
    arrived[i] = Math.min(bytes, PRECACHE_BYTES[i]);
    download.done += arrived[i] - before;
    if (Date.now() - told >= PROGRESS_MS) {
      told = Date.now();
      void tell({ type: "download", ...download });
    }
  };
  try {
    await Promise.all(
      PRECACHE.map(async (path, i) => {
        const request = new Request(path, { cache: "reload", signal: stop.signal });
        const response = await fetch(request);
        if (!response.ok) throw new Error(`${path}: ${response.status}`);
        const reading = response.clone().body?.getReader();
        let bytes = 0;
        const counting = (async () => {
          for (let chunk = await reading?.read(); chunk && !chunk.done; chunk = await reading.read()) count(i, (bytes += chunk.value.byteLength));
        })();
        await Promise.all([cache.put(request, response), counting]);
        count(i, PRECACHE_BYTES[i]);
      }),
    );
  } catch (e) {
    downloading = false;
    stop.abort();
    await tell({ type: "failed" });
    throw e;
  }
  downloading = false;
  await tell({ type: "downloaded" });
}

async function tell(message) {
  for (const client of await self.clients.matchAll({ includeUncontrolled: true, type: "window" })) client.postMessage(message);
}

self.addEventListener("message", (event) => {
  // a new version waits for the landing page to ask, so that it never takes over from a game in progress
  if (event.data === "activate") self.skipWaiting();
  else if (event.data === "download?" && downloading) event.source?.postMessage({ type: "download", ...download });
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("nethack-") && k !== CACHE && k !== KEPT).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (CORE_PATHS.has(new URL(request.url).pathname)) {
    event.respondWith(keptCore(request));
    return;
  }
  if (ON_USE_PATHS.has(new URL(request.url).pathname)) {
    event.respondWith(keptOnUse(event));
    return;
  }
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      // ignoreSearch: the page may be opened with a query string. ignoreVary: servers may
      // send Vary: Origin, and the precache requests had no Origin but crossorigin ones do
      const cached = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
      if (cached) return cached;
      if (request.mode === "navigate") {
        // a page's address without its trailing slash, which the host would only redirect
        const url = new URL(request.url);
        if (!url.pathname.endsWith("/")) {
          const page = await cache.match(new URL(`${url.pathname}/`, url), { ignoreSearch: true });
          if (page) return page;
        }
        // every other address is the app's, which shows the page for it, except a file's and the Functions'
        if (!HOST_PATHS.some((path) => url.pathname.startsWith(path)) && !/\/[^/]+\.[^/]+$/.test(url.pathname)) {
          const app = await cache.match("./");
          if (app) return app;
        }
      }
      return fetch(request);
    }),
  );
});

// the kept copy at once, and a fresh one kept for next time, so a changed file still arrives
async function keptOnUse(event) {
  const url = new URL(event.request.url);
  const key = url.origin + url.pathname;
  const kept = await caches.open(KEPT);
  const hit = await kept.match(key, { ignoreVary: true });
  const fresh = fetch(event.request).then(async (response) => {
    if (response.ok && response.status === 200) await kept.put(key, response.clone());
    return response;
  });
  if (!hit) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return hit;
}

// a core's file never changes under its name, so a kept copy is served as it is, and one not kept from the network
async function keptCore(request) {
  const url = new URL(request.url);
  const hit = await (await caches.open(KEPT)).match(url.origin + url.pathname, { ignoreVary: true });
  return hit ?? fetch(request);
}
