import { nextSiteUpdate, type SiteUpdate, type SiteUpdateEvent } from "../port/site-update";

const SCRIPT = `${import.meta.env.BASE_URL}sw.js`;
const RETRY_MS = 3000;
const GAME_PAGE_LOCK = "nethack-page";

export function registerServiceWorker() {
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register(SCRIPT).catch((e) => console.warn("offline support unavailable", e));
  }
}

/** For a game page, from its load: the lock the worker takes later doesn't cover a page still starting, or a second tab. */
export function holdOffUpdates() {
  void navigator.locks?.request(GAME_PAGE_LOCK, { mode: "shared" }, () => new Promise<void>(() => {}));
}

async function gamePageOpen(): Promise<boolean> {
  // without locks there's no telling, and a new version also arrives once every tab has closed
  if (!navigator.locks) return true;
  const { held } = await navigator.locks.query();
  return !!held?.some((lock) => lock.name === GAME_PAGE_LOCK);
}

export interface UpdateWatch {
  stop(): void;
  /** Looks again for the new version, after a download that failed. */
  retry(): void;
}

/**
 * Moves to a waiting new version and reloads, once nothing would be interrupted: only a page outside the game may.
 * Meanwhile tells `changed` how the download is going. With `look`, the page was told there's a new version, and looks for it.
 */
export function updateWhenIdle(busy: () => boolean, changed: (update: SiteUpdate) => void = () => {}, look = false): UpdateWatch {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return { stop: () => {}, retry: () => {} };
  const sw = navigator.serviceWorker;
  let controlled = !!sw.controller;
  let reload = false;
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let update: SiteUpdate = { stage: "none" };
  let registration: ServiceWorkerRegistration | null = null;
  const followed = new WeakSet<object>();
  const told = (event: SiteUpdateEvent) => {
    const next = nextSiteUpdate(update, event);
    if (next === update) return;
    update = next;
    if (!stopped) changed(update);
  };
  // the first install's taking control of this page changes nothing it runs
  const taken = () => {
    reload = controlled;
    controlled = true;
  };
  const heard = (e: MessageEvent) => {
    const message = e.data as { type?: string; done?: number; total?: number } | null;
    // only from the version coming down, not one that has already failed or been replaced
    if (!registration?.installing || e.source !== registration.installing) return;
    if (message?.type === "download") told({ kind: "download", done: message.done ?? 0, total: message.total ?? 0 });
    else if (message?.type === "failed") told({ kind: "failed" });
  };
  const follow = (worker: ServiceWorker) => {
    if (followed.has(worker)) return;
    followed.add(worker);
    told({ kind: "found" });
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed") {
        told({ kind: "downloaded" });
        void check();
      } else if (worker.state === "redundant" && !registration?.waiting && (!registration?.installing || registration.installing === worker)) told({ kind: "failed" });
    });
    // it may be part way through already
    worker.postMessage("download?");
  };
  const check = async () => {
    if (!registration || busy()) return;
    if (reload) location.reload();
    else if (registration.waiting) {
      const held = await gamePageOpen();
      told({ kind: "held", held });
      if (!held && registration.waiting) {
        registration.waiting.postMessage("activate");
        document.documentElement.dataset.updateAsked = "true";
      }
    }
  };
  const watch = (r: ServiceWorkerRegistration) => {
    registration = r;
    if (!followed.has(r)) {
      followed.add(r);
      r.addEventListener("updatefound", () => r.installing && follow(r.installing));
    }
    if (r.installing) follow(r.installing);
    else if (r.waiting) {
      told({ kind: "found" });
      told({ kind: "downloaded" });
    }
  };
  const lookAgain = (r: ServiceWorkerRegistration) =>
    r.update().then(
      () => !r.installing && !r.waiting && told({ kind: "nothing" }),
      () => told({ kind: "failed" }),
    );
  sw.addEventListener("controllerchange", taken);
  sw.addEventListener("message", heard);
  if (look) told({ kind: "looking" });
  sw.register(SCRIPT)
    .then((r) => {
      if (stopped) return;
      watch(r);
      if (look && !r.installing && !r.waiting) void lookAgain(r);
      let checks = 0;
      void check();
      timer = setInterval(() => {
        void check().then(() => (document.documentElement.dataset.updateChecks = String(++checks)));
      }, RETRY_MS);
    })
    .catch((e) => {
      console.warn("offline support unavailable", e);
      told({ kind: "nothing" });
    });
  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
      sw.removeEventListener("controllerchange", taken);
      sw.removeEventListener("message", heard);
    },
    retry: () => {
      if (stopped) return;
      told({ kind: "looking" });
      // a first download that failed takes its registration with it
      void sw
        .getRegistration(SCRIPT)
        .then((r) => (r?.active ? r : sw.register(SCRIPT)))
        .then((r) => {
          watch(r);
          if (!r.installing && !r.waiting) return lookAgain(r);
        })
        .catch(() => told({ kind: "failed" }));
    },
  };
}
