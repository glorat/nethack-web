// Whether each ruleset's core is kept for offline play, and getting it there when it's wanted. The page only fetches a
// core's files; the service worker keeps them.
import type { Ruleset } from "./rulesets";

export type CoreState =
  | { stage: "checking" }
  /** Read in full by the page, which the service worker then keeps. */
  | { stage: "kept" }
  | { stage: "absent" }
  /** `done` of the `total` bytes have arrived. */
  | { stage: "downloading"; done: number; total: number }
  /** For as long as the page is open. */
  | { stage: "failed" };

export interface CoreFile {
  url: string;
  bytes: number;
}

export interface CoreStore {
  /** Whether a service worker keeps what the page fetches. */
  controlled(): boolean;
  /** Whether every one of the addresses is kept. */
  kept(urls: string[]): Promise<boolean>;
  /** Fetches a file, telling `arrived` how many bytes of it have so far; rejects if it can't be had. */
  fetch(url: string, arrived: (bytes: number) => void): Promise<void>;
}

export class CoreDownloads {
  private readonly states = new Map<Ruleset, CoreState>();
  private readonly waiting = new Map<Ruleset, ((kept: boolean) => void)[]>();
  private readonly asked = new Set<Ruleset>();

  constructor(
    private readonly store: CoreStore,
    private readonly files: (ruleset: Ruleset) => CoreFile[],
    private readonly changed: (ruleset: Ruleset, state: CoreState) => void = () => {},
  ) {}

  /** Null until it's asked for while a service worker keeps it. */
  state(ruleset: Ruleset): CoreState | null {
    return this.states.get(ruleset) ?? null;
  }

  /** Gets the core kept if it isn't; true once it's ready to load, false if it can't be had. Without a service worker, every core is ready. */
  ask(ruleset: Ruleset): Promise<boolean> {
    this.asked.add(ruleset);
    if (!this.store.controlled()) return Promise.resolve(true);
    const state = this.states.get(ruleset);
    if (state?.stage === "kept") return Promise.resolve(true);
    if (state?.stage === "failed") return Promise.resolve(false);
    const ready = new Promise<boolean>((resolve) => this.waiting.set(ruleset, [...(this.waiting.get(ruleset) ?? []), resolve]));
    if (!state) void this.get(ruleset);
    return ready;
  }

  /** A service worker has begun to keep what the page fetches: what was asked for before then is asked for again. */
  controlTaken(): void {
    for (const ruleset of this.asked) if (!this.states.has(ruleset)) void this.ask(ruleset);
  }

  private set(ruleset: Ruleset, state: CoreState): void {
    this.states.set(ruleset, state);
    this.changed(ruleset, state);
    if (state.stage !== "kept" && state.stage !== "failed") return;
    for (const resolve of this.waiting.get(ruleset) ?? []) resolve(state.stage === "kept");
    this.waiting.delete(ruleset);
  }

  private async get(ruleset: Ruleset): Promise<void> {
    this.set(ruleset, { stage: "checking" });
    const files = this.files(ruleset);
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    // a file's size at build time caps its share, so the total is reached only once every file is in
    const arrived = files.map(() => 0);
    try {
      if (await this.store.kept(files.map((f) => f.url))) return this.set(ruleset, { stage: "kept" });
      this.set(ruleset, { stage: "absent" });
      this.set(ruleset, { stage: "downloading", done: 0, total });
      await Promise.all(
        files.map((f, i) =>
          this.store.fetch(f.url, (bytes) => {
            arrived[i] = Math.min(bytes, f.bytes);
            // the other file may have failed already
            if (this.states.get(ruleset)?.stage === "downloading") this.set(ruleset, { stage: "downloading", done: arrived.reduce((sum, b) => sum + b, 0), total });
          }),
        ),
      );
    } catch {
      return this.set(ruleset, { stage: "failed" });
    }
    this.set(ruleset, { stage: "kept" });
  }
}
