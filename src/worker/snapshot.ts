// The snapshots a replay keeps of its core, to go back to. A snapshot changes little of the core's memory since the
// one before it, so memory is kept in chunks, each shared with the snapshot before when it's the same, and files
// the same way.
import type { CoreSnapshot } from "./replayer";

const CHUNK = 4096;
// what a snapshot's JS objects hold besides its chunks and files, mostly the map cells it keeps from being let go:
// about this much each, over a 46,000-turn game
const OBJECTS = 350_000;

interface Kept<T> {
  /** Without its memory, which `chunks` holds. */
  snapshot: CoreSnapshot;
  chunks: Int32Array[];
  length: number;
  extra: T;
}

const same = (a: Int32Array, b: Int32Array) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);

export class Snapshots<T extends { turn: number }> {
  /** In the order the game reached them. */
  private kept: Kept<T>[] = [];
  /** How many kept snapshots hold each chunk or file, to count each once. */
  private holders = new Map<ArrayBufferView, number>();
  private bytes = 0;

  constructor(
    /** Turns between snapshots, doubled each time the budget runs out. */
    private every: number,
    /** Bytes the snapshots may hold: past it, every other one goes. */
    private readonly budget: number,
    private readonly objects = OBJECTS,
  ) {}

  /** Whether a snapshot at this turn is wanted: none kept is nearer than `every` turns. */
  wants(turn: number): boolean {
    return !this.kept.some((k) => Math.abs(k.extra.turn - turn) < this.every);
  }

  add(snapshot: CoreSnapshot, extra: T): void {
    const at = this.kept.findIndex((k) => order(k.snapshot) > order(snapshot));
    const index = at === -1 ? this.kept.length : at;
    const before = this.kept[index - 1];
    const memory = snapshot.core.memory;
    const chunks: Int32Array[] = [];
    for (let i = 0; i < memory.length; i += CHUNK) {
      const chunk = new Int32Array(memory.buffer, memory.byteOffset + i, Math.min(CHUNK, memory.length - i) / 4);
      const old = before?.chunks[i / CHUNK];
      chunks.push(old && same(chunk, old) ? old : chunk.slice());
    }
    const files = new Map<string, Uint8Array>();
    for (const [name, data] of snapshot.files) {
      const old = before?.snapshot.files.get(name);
      files.set(name, old && sameBytes(old, data) ? old : data);
    }
    const kept = { snapshot: { ...snapshot, core: { ...snapshot.core, memory: new Uint8Array(0) }, files }, chunks, length: memory.length, extra };
    this.kept.splice(index, 0, kept);
    this.hold(kept, 1);
    while (this.bytes > this.budget && this.kept.length > 1) this.thin();
  }

  /**
   * The last snapshot before this turn, or at or before this recording line, whole again. Before the turn, not at it:
   * a save and its restore share a turn, and going on from before it stops where playing from the start would.
   */
  before(to: { turn: number } | { line: number }, line: (extra: T) => number): { snapshot: CoreSnapshot; extra: T } | null {
    const reached = (k: Kept<T>) => ("turn" in to ? k.extra.turn < to.turn : line(k.extra) <= to.line);
    let kept: Kept<T> | undefined;
    for (const k of this.kept) if (reached(k)) kept = k;
    if (!kept) return null;
    const memory = new Uint8Array(kept.length);
    kept.chunks.forEach((chunk, i) => memory.set(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength), i * CHUNK));
    return { snapshot: { ...kept.snapshot, core: { ...kept.snapshot.core, memory } }, extra: kept.extra };
  }

  /** Drops every other snapshot, the first kept, and spaces later ones twice as far apart. */
  private thin(): void {
    const dropped = this.kept.filter((_, i) => i % 2 === 1);
    this.kept = this.kept.filter((_, i) => i % 2 === 0);
    for (const kept of dropped) this.hold(kept, -1);
    this.every *= 2;
  }

  private hold(kept: Kept<T>, by: 1 | -1): void {
    this.bytes += by * this.objects;
    for (const part of [...kept.chunks, ...kept.snapshot.files.values()]) {
      const holders = (this.holders.get(part) ?? 0) + by;
      if (holders === 0) {
        this.holders.delete(part);
        this.bytes -= part.byteLength;
      } else {
        if (holders === 1 && by === 1) this.bytes += part.byteLength;
        this.holders.set(part, holders);
      }
    }
  }
}

/** Where in the recording a snapshot was taken: by session, then line. */
const order = (s: CoreSnapshot) => s.session * 1e9 + s.host.at;
