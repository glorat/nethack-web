// The cores this browser keeps, for playing without a connection: each ruleset's core is one Core, the only code that
// downloads, keeps or replaces it. A game is started, carried on or watched only once its Core is ready; the service
// worker (sw.js) serves the kept copies, and the network for any not kept, and never keeps one itself.
import { reactive } from "vue";
import { coreBase, coreFiles } from "./port/cores";
import { RULESETS, type Ruleset } from "./port/rulesets";

const KEPT = __KEPT_CACHE__;
const KINDS = [".js", ".wasm"];

/**
 * unknown: not looked for yet. absent: not kept, or kept only under the name of a version whose core has changed since.
 * downloading: fetching what isn't kept. kept: both files are. unkept: both came whole, but the browser wouldn't keep
 * them, so the core plays only while connected. failed: a file didn't come whole, or what came wasn't one.
 */
export type CoreState = "unknown" | "absent" | "downloading" | "kept" | "unkept" | "failed";

const keyOf = (url: string) => {
  const { origin, pathname } = new URL(url);
  return origin + pathname;
};
// the dev server's cores keep their names when rebuilt, so nothing is kept there
const keeping = () => import.meta.env.PROD && typeof caches !== "undefined";
const contentType = (key: string) => (key.endsWith(".wasm") ? "application/wasm" : "text/javascript");

async function openKept(): Promise<Cache | null> {
  try {
    return await caches.open(KEPT);
  } catch (e) {
    console.warn("couldn't open the kept cores", e);
    return null;
  }
}

/** Whether a file is kept; one the browser can't read back counts as not. */
const isKept = (kept: Cache | null, key: string) =>
  kept
    ? kept.match(key, { ignoreVary: true }).then(
        (hit) => !!hit,
        () => false,
      )
    : Promise.resolve(false);

/** A core file read whole, or null if it didn't come, came cut off, or isn't one: the host answers a file it hasn't got with the app's page. */
async function download(key: string): Promise<Response | null> {
  try {
    const response = await fetch(key, { cache: "reload" });
    const type = contentType(key);
    if (response.status !== 200 || !(response.headers.get("content-type") ?? "").includes(type.split("/")[1])) {
      console.warn(`not a core file: ${key}`, response.status, response.headers.get("content-type"));
      return null;
    }
    return new Response(await response.arrayBuffer(), { headers: { "content-type": type } });
  } catch (e) {
    console.warn(`couldn't download ${key}`, e);
    return null;
  }
}

class Core {
  state: CoreState = "unknown";
  private running: Promise<void> | null = null;

  constructor(readonly ruleset: Ruleset) {}

  get playable(): boolean {
    return this.state === "kept" || this.state === "unkept";
  }

  private get files(): string[] {
    return Object.values(coreFiles(this.ruleset)).map(keyOf);
  }

  /** Reads what's kept again, as another tab may have kept it since; one kept only under an older name is downloaded again. */
  async look(): Promise<void> {
    if (!keeping() || this.running) return;
    const kept = await openKept();
    const here = (await Promise.all(this.files.map((key) => isKept(kept, key)))).every(Boolean);
    if (this.running) return;
    if (here) this.state = "kept";
    else if (await this.keptBefore(kept)) return this.fetch();
    else if (this.state === "unknown" || this.state === "kept") this.state = "absent";
  }

  /** Has the core, downloading what isn't kept, once for every caller at a time: says whether it can be played. */
  async ready(): Promise<boolean> {
    if (!keeping()) return true;
    await this.fetch();
    return this.playable;
  }

  fetch(): Promise<void> {
    return (this.running ??= this.run().finally(() => (this.running = null)));
  }

  private async run(): Promise<void> {
    const kept = await openKept();
    const missing = (await Promise.all(this.files.map(async (key) => ((await isKept(kept, key)) ? null : key)))).filter((key) => key !== null);
    if (!missing.length) {
      this.state = "kept";
      return;
    }
    this.state = "downloading";
    const came = await Promise.all(missing.map(download));
    if (came.some((response) => !response)) {
      this.state = "failed";
      return;
    }
    const stored =
      !!kept &&
      (
        await Promise.all(
          missing.map((key, i) =>
            kept.put(key, came[i]!).then(
              () => true,
              (e: unknown) => (console.warn(`couldn't keep ${key}`, e), false),
            ),
          ),
        )
      ).every(Boolean);
    this.state = stored ? "kept" : "unkept";
  }

  /** Whether a copy of this core from another version is kept. It's left there: a tab open on that version may need it. */
  private async keptBefore(kept: Cache | null): Promise<boolean> {
    if (!kept) return false;
    const folder = keyOf(coreBase(this.ruleset));
    const current = this.files;
    const keys = await kept.keys().catch(() => []);
    return keys.some((r) => {
      const key = keyOf(r.url);
      return key.startsWith(folder) && KINDS.some((kind) => key.endsWith(kind)) && !current.includes(key);
    });
  }
}

/** Each ruleset's core, its state shown as it changes. */
export const cores = reactive(Object.fromEntries(RULESETS.map((r) => [r, new Core(r)]))) as Record<Ruleset, Core>;
