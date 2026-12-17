// A game's recording as a watcher has it, kept up to date by the batches its player writes: each batch, by its ID,
// replaces the recording from its first line on, as the server rebuilds it.

/** A batch as Firestore holds it: its ID, `{generation}-{first line}`, and its lines. */
export interface Batch {
  id: string;
  lines: string;
}

/** What the replay needs after some batches: lines to go on with, or a recording changed before its end to start again. */
export type FollowChange = { lines: string[] } | { text: string } | null;

export class Following {
  private lines: string[];
  /** The generation of the last batch taken; an older one is from before a cut back, and changes nothing. */
  private generation = 0;
  /** Batches that start past the recording's end, until the ones before them come. */
  private waiting = new Map<string, Batch>();

  constructor(recording: string) {
    this.lines = recording === "" ? [] : recording.replace(/\n$/, "").split("\n");
  }

  get text(): string {
    return this.lines.length ? `${this.lines.join("\n")}\n` : "";
  }

  add(batches: Batch[]): FollowChange {
    for (const b of batches) this.waiting.set(b.id, b);
    const before = this.lines;
    for (const id of [...this.waiting.keys()].sort()) {
      const [generation, first] = id.split("-").map(Number);
      const start = Math.max(0, first - 1);
      if (generation < this.generation) {
        this.waiting.delete(id);
        continue;
      }
      if (start > this.lines.length) break;
      const batch = this.waiting.get(id)!;
      this.waiting.delete(id);
      const lines = batch.lines.split("\n");
      // a batch of the same generation that ends within what's here already has its lines here
      if (generation > this.generation || start + lines.length > this.lines.length) this.lines = [...this.lines.slice(0, start), ...lines];
      this.generation = generation;
    }
    if (this.lines === before) return null;
    const kept = before.findIndex((line, i) => this.lines[i] !== line);
    if (kept >= 0) return { text: this.text };
    return this.lines.length > before.length ? { lines: this.lines.slice(before.length) } : null;
  }
}
