import { expect, test } from "vitest";
import { gameFiles } from "../../src/online/kept-save";
import { CORES, replayCore, Session } from "./harness";

async function settle(g: Session) {
  while (g.prompt && g.prompt.kind !== "poskey" && !g.ended) {
    const p = g.prompt;
    if (p.kind === "text") await g.dismiss();
    else if (p.kind === "menu") await g.answer({ kind: "menu", selection: [] });
    else if (p.kind === "yn") await g.yn(p.choices.includes("n") ? "n" : "\x1b");
    else throw new Error(`unexpected ${JSON.stringify(p).slice(0, 200)}`);
  }
}

/** Walks about, searches and picks up, with level teleports in debug mode so the save holds several levels. */
async function play(g: Session, seed: number, wizard: boolean) {
  let n = seed;
  for (let i = 0; i < 300 && !g.ended; i++) {
    n = (n * 1103515245 + 12345) % 2147483648;
    const pick = (n >> 16) % 40;
    if (pick < 24) await g.send("hjklyubn"[(n >> 8) % 8].repeat(1 + ((n >> 12) % 5)));
    else if (pick < 30) await g.send("ssss");
    else if (pick < 33) await g.send(">");
    else if (pick < 35 && wizard) {
      await g.send("\x16");
      if (g.prompt?.kind === "getlin") await g.getlin(String(2 + ((n >> 8) % 8)));
    } else await g.send(",");
    await settle(g);
  }
}

/** As online: a new core seed at each start and restore, and seeds injected on a timetable. */
function serverSeeds(base: number) {
  let asked = 0;
  return {
    randomSeed: () => base * 1000 + asked++,
    injectedSeed: (turn: number) => (turn > 0 && turn % 40 === 0 ? { seed: base + turn } : null),
  };
}

const GAMES = [
  [11, false],
  [12, false],
  [21, true],
] as const;

for (const ruleset of CORES)
  for (const [seed, wizard] of GAMES) {
    test(`a game's save on the ${ruleset} core, kept as it's saved, is the one replaying its recording makes${wizard ? ", over several levels" : ""}`, async () => {
      const g = await (await Session.start({ ruleset, seeds: serverSeeds(seed), wizard, options: "time" })).skipText();
      await play(g, seed, wizard);
      expect(g.ended).toBe(false);
      await g.send("S");
      await settle(g);
      const { text, files } = g.saved!;
      expect(text).toMatch(/\d+ end save\n$/);

      const replayed = await replayCore(text, ruleset);
      expect(replayed.error).toBeNull();
      const kept = gameFiles(files);
      expect([...kept.keys()].some((f) => /^\d+/.test(f))).toBe(true);
      expect(kept).toEqual(gameFiles(replayed.files));
    }, 60000);
  }
