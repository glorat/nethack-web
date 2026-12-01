import type { GameMode } from "./modes";

// A typed character name made safe as tty and Cocoa make it: the name becomes part of the
// save file's name, a leading digit would run into the uid before it, and NETHACKOPTIONS
// can't carry commas or colons.

const PL_NSIZ = 32;

export function playerName(typed: string): string {
  return [...typed.trim().slice(0, PL_NSIZ - 1)]
    .map((c, i) => (/[A-Za-z@-]/.test(c) || (/[0-9]/.test(c) && i > 0) ? c : "_"))
    .join("");
}

// each mode keeps its own, so a name from one never turns up in the other
const NAME_KEYS: Record<GameMode, string> = { offline: "nethack-web.name", online: "nethack-web.onlineName" };

export function savedName(mode: GameMode): string {
  try {
    return localStorage.getItem(NAME_KEYS[mode]) ?? "";
  } catch {
    return "";
  }
}

/** False if the browser wouldn't keep it. */
export function saveName(mode: GameMode, name: string): boolean {
  try {
    localStorage.setItem(NAME_KEYS[mode], name);
    return true;
  } catch {
    return false;
  }
}

export function forgetName(mode: GameMode): void {
  try {
    localStorage.removeItem(NAME_KEYS[mode]);
  } catch {
    // nothing kept, so nothing to forget
  }
}
