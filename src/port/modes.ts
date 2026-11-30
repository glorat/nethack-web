// The two modes, each under its own address, and the one the site's root opens.

import { type GameMode, MODES, type Page, PAGES, pageDirectory } from "./site-pages";

export type { GameMode, Page };

const BASE = import.meta.env.BASE_URL;
const MODE_KEY = "nethack-web.lastMode";
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const homeAddress = (mode: GameMode) => `${BASE}${pageDirectory(mode, "home")}`;
export const playAddress = (mode: GameMode) => `${BASE}${pageDirectory(mode, "play")}`;
export const watchAddress = (mode: GameMode) => `${BASE}${pageDirectory(mode, "watch")}`;

const PLACE = new RegExp(`^${escaped(BASE)}(${MODES.join("|")})(?:/(?:(${PAGES.filter((p) => p !== "home").join("|")})/?)?)?$`);

/** Which mode and page an address is, or null for one outside both, such as the root. */
export function placeOf(pathname: string): { mode: GameMode; page: Page } | null {
  const match = PLACE.exec(pathname);
  return match ? { mode: match[1] as GameMode, page: (match[2] as Page | undefined) ?? "home" } : null;
}

/** The mode the root opens: the one last visited, or online the first time. */
export const rootMode = (): GameMode => lastMode() ?? "online";

/**
 * The links a page at this address follows without loading another document: its own mode's pages, other than the
 * game's. Online's connection mustn't carry into offline pages, and a game page holds the core for as long as it's open.
 */
export function routedLinks(pathname: string): RegExp {
  const place = pathname === BASE ? { mode: rootMode(), page: "home" } : placeOf(pathname);
  if (place?.page !== "home") return /(?!)/;
  return new RegExp(`^${escaped(homeAddress(place.mode))}(?!(?:play|watch)(?:[/?#]|$))`);
}

/** The mode last visited, for the root to open; null for a first visit or a browser that keeps nothing. */
export function lastMode(): GameMode | null {
  try {
    const mode = localStorage.getItem(MODE_KEY);
    return mode === "online" || mode === "offline" ? mode : null;
  } catch {
    return null;
  }
}

export function keepLastMode(mode: GameMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {}
}
