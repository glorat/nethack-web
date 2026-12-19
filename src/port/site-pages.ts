// Each mode's pages, and what each says of itself in the browser's tab and in link previews. The app sets the title as
// it shows a page, and the build writes a copy of the app for each page with this in its head, for previews that run no
// script. Imports nothing that needs Vite, as the build reads it.
import { PITCH } from "./pitch";

export type GameMode = "online" | "offline";
export const MODES: readonly GameMode[] = ["online", "offline"];
export const PAGES = ["home", "play", "watch", "scores", "firsts", "playing", "recent", "games", "players", "news"] as const;
export type Page = (typeof PAGES)[number];

/** The pages each mode has: the high scores, the firsts, the games in progress, the recent games, the player's own games, players' profiles and what's new are online's alone. */
const MODE_PAGES: Record<GameMode, readonly Page[]> = { online: PAGES, offline: ["home", "play", "watch"] };
export const hasPage = (mode: GameMode, page: Page): boolean => MODE_PAGES[mode].includes(page);
/** The game and watching one, which each hold the core for as long as they're open. */
export const isGamePage = (page: Page): page is "play" | "watch" => page === "play" || page === "watch";

/** Where a page is under the site's base: "online/", "online/play/". */
export const pageDirectory = (mode: GameMode, page: Page): string => `${mode}/${page === "home" ? "" : `${page}/`}`;

export interface Head {
  title: string;
  description: string;
}

const ABOUT: Record<GameMode, string> = {
  online: "Finished games go on the public high scores. Sign in, and your games follow you to any device.",
  offline: "Your games stay in this browser, seen by no one else, and aren't backed up.",
};

export function headOf(mode: GameMode, page: Page): Head {
  const site = `nethack.app · ${mode === "online" ? "Online" : "Offline"}`;
  const titles: Record<Page, string> = { home: site, play: site, watch: `Watching · ${site}`, scores: `High Scores · ${site}`, firsts: `Firsts · ${site}`, playing: `Games in Progress · ${site}`, recent: `Recent Games · ${site}`, games: `Your Games · ${site}`, players: site, news: `What's New · ${site}` };
  return { title: titles[page], description: `${PITCH} ${ABOUT[mode]}` };
}

/**
 * Every page at an address of its own, by its directory, with its head and whether it's a game page: a profile is one
 * address per player, so it takes the site's.
 */
export const pageHeads = (): [string, Head, boolean][] =>
  MODES.flatMap((mode) => MODE_PAGES[mode].filter((page) => page !== "players").map((page): [string, Head, boolean] => [pageDirectory(mode, page), headOf(mode, page), isGamePage(page)]));
