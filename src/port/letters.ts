// The items of a menu the core gave no letter get one, so they can be typed: the next free one, or in a menu
// too long for that, one by position.
import type { MenuHow, MenuItem } from "../protocol";

const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** More selectable rows than letters: rows without a core letter are lettered by position instead. */
export function isLong(items: MenuItem[]): boolean {
  return items.filter((i) => i.identifier !== 0).length > LETTERS.length;
}

/** The label a row gets by its place among the rows lettered by position, said the way tty does. */
export function letterAt(position: number): string {
  return LETTERS[position % LETTERS.length];
}

/**
 * The label every selectable row shows: its core letter, kept whatever the menu's length, as tty keeps it; in a
 * long menu, rows without one get letters the core's don't use, by place in the displayed order, repeating.
 */
export function positionalLetters(items: MenuItem[], order: number[], how: MenuHow): Map<number, string> {
  const selectable = order.filter((i) => items[i].identifier !== 0);
  if (how === "none" || !isLong(items)) return new Map(selectable.map((i) => [i, items[i].accelerator]));
  const used = new Set(selectable.map((i) => items[i].accelerator));
  const free = [...LETTERS].filter((l) => !used.has(l));
  let position = 0;
  return new Map(selectable.map((i) => [i, items[i].accelerator || (free.length ? free[position++ % free.length] : "")]));
}

export function withLetters(how: MenuHow, items: MenuItem[]): MenuItem[] {
  if (how === "none" || isLong(items)) return items;
  const used = new Set(items.map((i) => i.accelerator));
  let next = 0;
  return items.map((item) => {
    if (item.identifier === 0 || item.accelerator) return item;
    while (next < LETTERS.length && used.has(LETTERS[next])) next++;
    return next < LETTERS.length ? { ...item, accelerator: LETTERS[next++] } : item;
  });
}
