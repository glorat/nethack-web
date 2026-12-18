// The snapshots a replay keeps of its core, to go back to. A snapshot changes little of the core's memory since the
// one before it, so memory is kept in chunks, each shared with the snapshot before when it's the same.
import type { CoreSnapshot } from "./replayer";

const CHUNK = 4096;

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

export class Snapshots<T extends { turn: number }> {
  /** In the order the game reached them. */
  private kept: Kept<T>[] = [];

  /** Snapshots at least `every` turns apart. */
  constructor(private every: number) {}

  /** Keeps snapshots at least `every` turns apart from now on, dropping those now too near the one before. */
  widen(every: number): void {
    if (every <= this.every) return;
    this.every = every;
    const kept: Kept<T>[] = [];
    for (const k of this.kept) if (!kept.length || k.extra.turn - kept[kept.length - 1]!.extra.turn >= every) kept.push(k);
    this.kept = kept;
  }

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
    this.kept.splice(index, 0, { snapshot: { ...snapshot, core: { ...snapshot.core, memory: new Uint8Array(0) } }, chunks, length: memory.length, extra });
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
}

/** Where in the recording a snapshot was taken: by session, then line. */
const order = (s: CoreSnapshot) => s.session * 1e9 + s.host.at;
