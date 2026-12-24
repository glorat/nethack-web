// A second core that follows a game by its recording as it's written, to catch
// a game that wouldn't replay while it's being played. See docs/recording.md.
import type { ShadowStatus } from "../protocol";
import type { NetHackModule } from "./memory";
import { type BootCore, bootOn, Recording, Replay, saveFiles } from "./replayer";

export class Shadow {
  private beforeText = "";
  private recording: Recording | null = null;
  /** Lines the core mustn't have yet: a replay only waits for more where the core waits for input. */
  private held: string[] = [];
  private started = false;
  private sawEnd = false;
  private turn = 0;
  private core: NetHackModule | null = null;
  /** Waiting at the end of the lines it was let have. */
  private atEnd = false;
  private finished = false;

  constructor(
    private readonly boot: BootCore,
    private readonly bones: (hash: string) => Uint8Array | undefined,
    private readonly status: (status: ShadowStatus) => void,
  ) {}

  /** It has done all it can with the lines it was let have, and is at their end or has stopped. */
  get idle(): boolean {
    return !this.started || this.finished || this.atEnd;
  }

  /** What the recording already held, before the lines to come. */
  before(text: string): void {
    // an earlier build may have written these, and a rebuild moves the pointers they hash
    this.beforeText = text.replace(/^(\d+ lv) \S+$/gm, "$1 -");
  }

  add(lines: string[], atPrompt: boolean): void {
    this.held.push(...lines);
    if (!atPrompt) return;
    const released = this.held;
    this.held = [];
    if (!this.started) this.start(released);
    else this.release(released);
  }

  private start(first: string[]): void {
    this.started = true;
    const text = this.beforeText + first.map((l) => `${l}\n`).join("");
    this.sawEnd = first.some((l) => /^\d+ end /.test(l));
    if (/^\d+ session (?:unrecorded|recover) /m.test(text)) {
      this.finished = true;
      this.status({ state: "unrecorded", turn: 0 });
      return;
    }
    const boot = bootOn(this.boot.ruleset, (session, files, host) =>
      this.boot(session, files, (m) => {
        this.core = m;
        return host(m);
      }),
    );
    const failed = (e: unknown) => {
      this.finished = true;
      this.status({
        state: "mismatch",
        turn: this.turn,
        message: e instanceof Error ? e.message : String(e),
        files: this.core ? Object.fromEntries([...saveFiles(this.core)].filter(([f]) => !/^(record|logfile|xlogfile)$/.test(f))) : undefined,
      });
    };
    try {
      this.recording = new Recording();
      this.recording.push(text);
    } catch (e) {
      return failed(e);
    }
    void new Replay(
      this.recording,
      boot,
      {
        post: () => {},
        pace: ({ turn }) => {
          if (turn !== undefined) {
            this.turn = turn;
            this.status({ state: "following", turn });
          }
          return Promise.resolve();
        },
        delay: () => Promise.resolve(),
        bones: this.bones,
        sameBuild: true,
        waiting: () => {
          this.atEnd = true;
          // the page writes nothing after its game's end, so a replay held there has played it all
          if (this.sawEnd && !this.finished) {
            this.finished = true;
            this.status({ state: "ended", turn: this.turn });
          }
        },
      },
    ).failed.catch(failed);
  }

  private release(lines: string[]): void {
    this.atEnd = false;
    if (lines.some((l) => /^\d+ end /.test(l))) this.sawEnd = true;
    this.recording?.push(lines.map((l) => `${l}\n`).join(""));
  }
}
