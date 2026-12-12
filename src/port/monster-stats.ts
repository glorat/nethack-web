import { MONSTER_IDS } from "./monster-ids";
import { parseMonsterTable } from "./monster-rules";
import table from "./monsters.json";

const NUMMONS = MONSTER_IDS.length;
// display.h's glyphs: a male then a female picture of every monster, for each way a monster is shown
const GLYPH_MON_OFF = 0;
const GLYPH_PET_OFF = GLYPH_MON_OFF + 2 * NUMMONS;
const GLYPH_DETECT_OFF = GLYPH_PET_OFF + 2 * NUMMONS + 1;
const GLYPH_RIDDEN_OFF = GLYPH_DETECT_OFF + 4 * NUMMONS;
const MONSTER_GLYPHS = [GLYPH_MON_OFF, GLYPH_PET_OFF, GLYPH_DETECT_OFF, GLYPH_RIDDEN_OFF];

/** The monster a map glyph shows, as the core's `glyph_to_mon()`, or null for anything else. */
export function glyphMonster(glyph: number): number | null {
  const from = MONSTER_GLYPHS.find((off) => glyph >= off && glyph < off + 2 * NUMMONS);
  return from === undefined ? null : (glyph - from) % NUMMONS;
}

const { monsters } = parseMonsterTable(table);

/** The monster's numbers as the wiki's infobox gives them, such as "Base level 2 · Speed 18 · Base AC 3 · Base MR 0". */
export function monsterStats(monster: number): string {
  const m = monsters[monster];
  return `Base level ${m.level} · Speed ${m.speed} · Base AC ${m.ac} · Base MR ${m.mr}`;
}
