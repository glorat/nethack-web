// A game's recording as a watcher has it, kept up to date by the batches its player writes. As the server reads the
// log, a batch counts only if it starts where the recording ends: one that starts earlier is left out, and one that
// starts later waits for the batches before it.

/** A batch as Firestore holds it: its ID, `{generation}-{first line}`, and its lines. */
export interface Batch {
  id: string;
  lines: string;
}

export class Following {
  private length: number;
  /** Batches that start past the recording's end, by where they start, until the ones before them come. */
  private waiting = new Map<number, Batch>();

  constructor(recording: string) {
    this.length = recording === "" ? 0 : recording.replace(/\n$/, "").split("\n").length;
  }

  /** The lines the batches add to the recording, in order; none if they add nothing yet. */
  add(batches: Batch[]): string[] {
    for (const b of batches) {
      const start = Math.max(0, Number(b.id.split("-")[1]) - 1);
      if (start >= this.length && !this.waiting.has(start)) this.waiting.set(start, b);
    }
    const added: string[] = [];
    for (let next = this.waiting.get(this.length); next; next = this.waiting.get(this.length)) {
      this.waiting.delete(this.length);
      const lines = next.lines.split("\n");
      added.push(...lines);
      this.length += lines.length;
    }
    for (const start of this.waiting.keys()) if (start < this.length) this.waiting.delete(start);
    return added;
  }
}
