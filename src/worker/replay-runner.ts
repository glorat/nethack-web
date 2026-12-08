// Plays a recording for the page: at a chosen speed, pausing, stepping a turn
// at a time, and seeking without showing the way: on from where it is to a later
// point, or again from the start to an earlier one.
import { applyEvents, initialState } from "../port/state";
import type { GameEvent, ReplayControl, ReplayMessage, ReplayProgress } from "../protocol";
import { type BootCore, never, replay } from "./replayer";

// animations play up to 1×; faster, only what they did shows
const ANIMATE_UP_TO = 2;
const DELAY_MS = 50;
// at full speed the core never gives the worker back otherwise, so controls would wait for the session's end
const YIELD_EVERY_MS = 30;
// a browser can't redraw the map for every event at speed, and falls far behind trying
const SEND_EVERY_MS = 30;

export interface RunnerPage {
  events(events: GameEvent[]): void;
  replay(message: ReplayMessage): void;
}

export class ReplayRunner {
  /** Which playing-through this is; a seek starts another, and the ones before it stop answering. */
  private run = 0;
  private playing = true;
  private stepping = false;
  private seekTo: { turn: number } | { line: number } | null = null;
  /** Play on once the seek arrives, rather than pause there. */
  private playOnArrival = false;
  private turn = 0;
  private line = 0;
  private state = initialState();
  private ended: ReplayProgress["ended"] = null;
  /** Paces waiting for play to go on, woken by any control, each checking whether it's still wanted. */
  private waiting: (() => void)[] = [];
  private yielded = 0;
  private sleeping = 0;
  /** What the page hasn't been sent yet, at speeds that send only now and then. */
  private held: GameEvent[] = [];
  private sent = 0;

  constructor(
    private readonly text: string,
    /**
     * Boots cores for one playing-through; a new one is asked for at each seek.
     * `current` says whether that playing-through is still wanted, for a core
     * that finishes loading after a seek or stop not to start.
     */
    private readonly boot: (current: () => boolean) => BootCore,
    private readonly page: RunnerPage,
    private turnsPerSecond: number,
    private readonly bones?: (hash: string) => Uint8Array | undefined,
  ) {}

  /** Nothing more will happen until a control comes: no timer is running, and a pace is waiting for play to go on. */
  get idle(): boolean {
    return this.sleeping === 0 && this.waiting.length > 0;
  }

  start(): void {
    this.begin();
  }

  /** Stops for good: every core is left waiting, never answered again. */
  stop(): void {
    this.run++;
    const waiting = this.waiting;
    this.waiting = [];
    for (const wake of waiting) wake();
  }

  control(control: ReplayControl): void {
    this.sendHeld();
    switch (control.action) {
      case "play":
        if (this.ended) {
          this.seekTo = null;
          this.begin();
        }
        this.playing = true;
        break;
      case "pause":
        this.playing = false;
        // a pause during a seek holds when it arrives
        this.playOnArrival = false;
        break;
      case "step":
        if (this.ended) return;
        this.playOnArrival = false;
        this.stepping = true;
        this.playing = true;
        break;
      case "speed":
        this.turnsPerSecond = control.turnsPerSecond;
        break;
      case "seek":
        this.seekTo = "line" in control ? { line: control.line } : { turn: control.turn };
        this.playOnArrival = control.play === true;
        this.playing = false;
        this.stepping = false;
        if (!this.ahead(this.seekTo)) this.begin();
        break;
    }
    const waiting = this.waiting;
    this.waiting = [];
    for (const wake of waiting) wake();
    this.sendProgress();
  }

  /** The replay can carry on to this point rather than start again. */
  private ahead(to: { turn: number } | { line: number }): boolean {
    if (this.ended) return false;
    return "line" in to ? to.line > this.line : to.turn > this.turn;
  }

  private begin(): void {
    const run = ++this.run;
    this.turn = 0;
    this.line = 0;
    this.stepping = false;
    // the page has the game's frame up already; the cores' own start-up comes as events
    this.state = { ...initialState(), started: true };
    this.ended = null;
    this.page.replay({ type: "replay_state", state: this.state });
    replay(this.text, this.boot(() => run === this.run), {
      post: (events) => this.post(run, events),
      pace: (at) => this.pace(run, at),
      delay: () => this.delay(run),
      bones: this.bones,
    }).then(
      () => this.end(run, null),
      (e: unknown) => this.end(run, e instanceof Error ? e.message : String(e)),
    );
    this.progress();
  }

  private post(run: number, events: GameEvent[]): void {
    if (run !== this.run) return;
    this.state = applyEvents(this.state, events);
    if (this.seekTo !== null) return;
    if (this.turnsPerSecond > ANIMATE_UP_TO) this.held.push(...events.filter((e) => e.type !== "bell" && e.type !== "fx").map((e) => (e.type === "message" || e.type === "status" ? { ...e, past: true } : e)));
    else this.page.events(events);
  }

  private async delay(run: number): Promise<void> {
    if (this.seekTo === null && this.turnsPerSecond <= ANIMATE_UP_TO) await this.sleep(DELAY_MS);
    else await this.breathe();
    if (run !== this.run) return never();
  }

  private async pace(run: number, at: { turn?: number; line?: number }): Promise<void> {
    if (run !== this.run) return never();
    if (at.line !== undefined) this.line = at.line;
    if (this.seekTo !== null && "line" in this.seekTo && this.line > this.seekTo.line) {
      this.turn = at.turn ?? this.turn;
      this.arrive();
      this.progress();
    } else if (at.turn !== undefined) {
      this.turn = at.turn;
      if (this.seekTo !== null && "turn" in this.seekTo && at.turn >= this.seekTo.turn) this.arrive();
      else if (this.stepping) {
        this.stepping = false;
        this.playing = false;
      }
      this.progress();
    }
    if (this.seekTo !== null || !Number.isFinite(this.turnsPerSecond)) {
      if (this.seekTo === null && Date.now() - this.sent >= SEND_EVERY_MS) this.send();
      await this.breathe();
      if (run !== this.run) return never();
      if (this.seekTo !== null) return;
    } else if (at.turn !== undefined && this.playing) {
      if (this.turnsPerSecond > ANIMATE_UP_TO) this.send();
      await this.sleep(1000 / this.turnsPerSecond);
      if (run !== this.run) return never();
    }
    await this.untilPlaying(run);
  }

  private async untilPlaying(run: number): Promise<void> {
    if (!this.playing && this.seekTo === null) this.send();
    while (!this.playing && this.seekTo === null) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
      if (run !== this.run) return never();
    }
  }

  /** Lets the worker see the page's messages now and then while the core runs flat out. */
  private async breathe(): Promise<void> {
    if (Date.now() - this.yielded < YIELD_EVERY_MS) return;
    await this.sleep(0);
    this.yielded = Date.now();
  }

  private async sleep(ms: number): Promise<void> {
    this.sleeping++;
    await new Promise((resolve) => setTimeout(resolve, ms));
    this.sleeping--;
  }

  /** A seek has reached its turn: show all it skipped, and wait there. */
  private arrive(): void {
    this.seekTo = null;
    this.playing = this.playOnArrival && !this.ended;
    this.playOnArrival = false;
    this.page.replay({ type: "replay_state", state: this.state });
  }

  private end(run: number, error: string | null): void {
    if (run !== this.run) return;
    if (this.seekTo !== null) this.arrive();
    if (error) console.warn("the replay stopped", error);
    this.ended = { error };
    this.playing = false;
    this.stepping = false;
    this.progress();
  }

  private sendHeld(): void {
    if (!this.held.length) return;
    this.page.events(this.held);
    this.held = [];
  }

  private send(): void {
    this.sendHeld();
    this.sendProgress();
    this.sent = Date.now();
  }

  private progress(): void {
    if (this.seekTo !== null || !this.playing || this.ended || this.turnsPerSecond <= ANIMATE_UP_TO) this.send();
  }

  private sendProgress(): void {
    this.page.replay({
      type: "replay_progress",
      // the page shows a step as paused throughout
      progress: { turn: this.turn, line: this.line, playing: this.playing && !this.stepping, seeking: this.seekTo !== null, ended: this.ended },
    });
  }
}
