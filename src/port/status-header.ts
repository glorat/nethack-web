// The status panel's lines under the hero's name, as Cocoa words them (wincocoa.m RoleText, LevelText).
import type { StatusValue } from "../protocol";

/** "Neutral human valkyrie", or "Neutral (human) newt" while polymorphed. */
export function heroText(alignment: string, kind: string): string {
  return [alignment, kind].filter(Boolean).join(" ");
}

/** "The Gnomish Mines 3: level 5", or "The Dungeons of Doom: level 5" where the two agree. */
export function levelText(description: string, dungeon: string, level: number): string {
  if (!dungeon || description === dungeon) return description;
  if (!description.startsWith("Dlvl:")) return `${dungeon}: ${description}`;
  const depth = description.slice(5).trim();
  if (Number(depth) === level) return `${dungeon}: level ${depth}`;
  return `${dungeon} ${level}: level ${depth}`;
}

/**
 * What a banner says on arriving at a level: the dungeon, and the level within it; or a level's own name, such as the
 * Quest's home or Fort Ludios, with its dungeon under it where that differs.
 */
export function levelBanner(description: string, dungeon: string): { title: string; subtitle: string } {
  if (description.startsWith("Dlvl:")) return { title: dungeon || "The Dungeons of Doom", subtitle: `Level ${description.slice(5).trim()}` };
  return { title: description, subtitle: dungeon && dungeon !== description ? dungeon : "" };
}

/**
 * The experience level the hero rose to from one status to the next, or null: for none, a level lost, no status before,
 * or a form taken or left, which shows its own level in place of the hero's.
 */
export function levelGained(before: Record<string, StatusValue>, after: Record<string, StatusValue>): number | null {
  if (!before.BL_TITLE || before.BL_HD?.text || after.BL_HD?.text) return null;
  const was = Number(before.BL_XP?.text);
  const is = Number(after.BL_XP?.text);
  return is > was ? is : null;
}
