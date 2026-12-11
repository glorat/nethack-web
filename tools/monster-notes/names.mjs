// Swaps the numbers dump.c writes for the names the core's headers give them, and writes one monster a line.
// Usage: node names.mjs <include dir> <dump.json> <core commit> <out.json>
import { readFileSync, writeFileSync } from "node:fs";

const [include, dumpPath, core, outPath] = process.argv.slice(2);

/** The constants a header defines, as `#define` or enum members, by name. */
function constants(header) {
  const text = readFileSync(`${include}/${header}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const values = new Map();
  const pattern = /^\s*(?:#define\s+([A-Z][A-Z0-9_]*)\s+(.+?)|([A-Z][A-Z0-9_]*)\s*=\s*([^,\n]+),?)\s*$/gm;
  for (const m of text.matchAll(pattern)) {
    const [name, expr] = m[1] ? [m[1], m[2]] : [m[3], m[4]];
    const cleaned = expr.trim().replace(/\b(0x[0-9A-Fa-f]+|\d+)[UL]+\b/g, "$1");
    // only numbers, names defined above, | & << - and brackets; anything else isn't a constant
    if (!/^[\w\s|&<()x-]+$/.test(cleaned) || /^\w+\(/.test(cleaned)) continue;
    let known = true;
    const evaluated = cleaned.replace(/\b[A-Z][A-Z0-9_]*\b/g, (n) => {
      if (!values.has(n)) known = false;
      return String(values.get(n));
    });
    if (known) values.set(name, Function(`"use strict"; return (${evaluated});`)());
  }
  return values;
}

const all = new Map([...constants("monflag.h"), ...constants("monattk.h")]);
/** The names with `prefix` and their values, the first name for a value its own. */
function named(prefix, skip = []) {
  const byValue = new Map();
  for (const [name, value] of all)
    if (name.startsWith(prefix) && !skip.includes(name) && !byValue.has(value)) byValue.set(value, name.slice(prefix.length));
  return byValue;
}
const one = (table, value) => {
  const name = table.get(value);
  if (name === undefined) throw new Error(`no name for ${value} among ${[...table.values()].join(" ")}`);
  return name;
};
// a flag of several bits, such as M1_NOLIMBS, names them together in place of the single bits it takes in
// in BigInt, as JavaScript's own bitwise operators would make M1_METALLIVORE's bit negative
const bits = (table, number) => {
  const value = BigInt(number);
  const set = [...table].map(([mask, name]) => [BigInt(mask), name]).filter(([mask]) => mask && (value & mask) === mask);
  const names = set.filter(([mask]) => !set.some(([other]) => other !== mask && (other & mask) === mask)).map(([, name]) => name);
  const left = set.reduce((v, [mask]) => v & ~mask, value);
  if (left) throw new Error(`no names for bits ${left.toString(16)} of ${value.toString(16)}`);
  return names;
};

const AT = named("AT_", ["AT_ANY"]);
const AD = named("AD_", ["AD_ANY"]);
const MS = named("MS_");
const MZ = named("MZ_", ["MZ_HUMAN"]);
const MR = named("MR_");
const G = named("G_", ["G_FREQ", "G_IGNORE", "G_KNOWN", "G_GENOD", "G_EXTINCT", "G_GONE"]);
const M1 = named("M1_");
const M2 = named("M2_");
const M3 = named("M3_");
const flagNames = [...M1.values(), ...M2.values(), ...M3.values()];
// the flags go in one list without their prefixes, so no two may share a name
if (new Set(flagNames).size !== flagNames.length) throw new Error("two flags share a name once their prefixes go");

const monsters = JSON.parse(readFileSync(dumpPath, "utf8")).map((m) => {
  const { flags1, flags2, flags3, attacks, generation, sound, size, resists, conveys, ...rest } = m;
  return {
    ...rest,
    generation: bits(G, generation),
    attacks: attacks.map(([at, ad, n, d]) => [one(AT, at), one(AD, ad), n, d]),
    sound: one(MS, sound),
    size: one(MZ, size),
    resists: bits(MR, resists),
    conveys: bits(MR, conveys),
    flags: [...bits(M1, flags1), ...bits(M2, flags2), ...bits(M3, flags3)],
  };
});
writeFileSync(outPath, `{"core":${JSON.stringify(core)},"monsters":[\n${monsters.map((m) => JSON.stringify(m)).join(",\n")}\n]}\n`);
