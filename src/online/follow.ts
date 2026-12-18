// Which of a game's batches go on from its recording, as the server reads the log: in name order, a batch counts only
// if it starts where the lines so far end. One that starts earlier is left out, and one after a gap waits for it.

/** A batch as Firestore holds it: its name, `0001-{first line}`, and its lines. */
export interface Batch {
  id: string;
  lines: string;
}

/** The lines that batches, in name order, add to a recording of `end` lines, and how many lines it then has. */
export function goingOn(batches: Batch[], end: number): { lines: string[]; end: number } {
  const lines: string[] = [];
  for (const b of batches) {
    if (Number(b.id.split("-")[1]) - 1 !== end) continue;
    const more = b.lines.split("\n");
    lines.push(...more);
    end += more.length;
  }
  return { lines, end };
}
