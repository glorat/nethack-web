/** The recording a game's batches make, as the server reads them: in ID order, each counting only if it starts where the lines so far end. */
export function rebuildRecording(batches: { id: string; lines: string }[]): string {
  const lines: string[] = [];
  for (const { id, lines: text } of [...batches].sort((a, b) => (a.id < b.id ? -1 : 1))) if (Number(id.split("-")[1]) - 1 === lines.length) lines.push(...text.split("\n"));
  return lines.length ? `${lines.join("\n")}\n` : "";
}
