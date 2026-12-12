import { parseMonsterTable } from "./monster-rules";
import table from "./monsters.json";

const { monsters } = parseMonsterTable(table);

/** A monster's numbers as the wiki's infobox gives them, such as "Base level 2 · Speed 18 · Base AC 3 · Base MR 0". */
export function monsterStats(monster: number): string {
  const m = monsters[monster];
  return `Base level ${m.level} · Speed ${m.speed} · Base AC ${m.ac} · Base MR ${m.mr}`;
}
