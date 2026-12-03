// Decodes uuencoded files into a directory, each under the name its "begin" line gives.
// Usage: node scripts/uudecode.mjs <out-dir> <file.uu>...
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const [outDir, ...inputs] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
for (const input of inputs) {
  const lines = readFileSync(input, "latin1").split(/\r?\n/);
  const begin = lines.findIndex((l) => l.startsWith("begin "));
  if (begin < 0) throw new Error(`${input}: no begin line`);
  const name = basename(lines[begin].split(" ").slice(2).join(" "));
  const bytes = [];
  for (const line of lines.slice(begin + 1)) {
    if (line === "end") break;
    // each character carries six bits, offset by 32, with ` standing for 0; the first gives the line's byte count
    const six = (c) => (line.charCodeAt(c) - 32) & 63;
    const count = six(0);
    for (let i = 1, n = 0; n < count; i += 4) {
      const [a, b, c, d] = [six(i), six(i + 1), six(i + 2), six(i + 3)];
      for (const byte of [(a << 2) | (b >> 4), ((b & 15) << 4) | (c >> 2), ((c & 3) << 6) | d]) if (n++ < count) bytes.push(byte & 255);
    }
  }
  writeFileSync(join(outDir, name), Buffer.from(bytes));
}
