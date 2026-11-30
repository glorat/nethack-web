// Each mode's pages, and what each says of itself in the browser's tab and in link previews. The app sets the title as
// it shows a page, and the build writes a copy of the app for each page with this in its head, for previews that run no
// script. Imports nothing that needs Vite, as the build reads it.
import { PITCH } from "./pitch";

export type GameMode = "online" | "offline";
export const MODES: readonly GameMode[] = ["online", "offline"];
export const PAGES = ["home", "play", "watch"] as const;
export type Page = (typeof PAGES)[number];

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
  const titles: Record<Page, string> = { home: site, play: site, watch: `Watching · ${site}` };
  return { title: titles[page], description: `${PITCH} ${ABOUT[mode]}` };
}

/** Every page, by its directory, with its head. */
export const pageHeads = (): [string, Head][] => MODES.flatMap((mode) => PAGES.map((page): [string, Head] => [pageDirectory(mode, page), headOf(mode, page)]));
