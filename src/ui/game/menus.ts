import { DISCORD_URL } from "../../port/community";
import { WIKI_URL } from "../../port/describe";
import { biggerTextSize, DEFAULT_TEXT_SIZE, smallerTextSize } from "../../port/textsize";
import { COMMAND_MENUS, type CommandItem, GAME_MENU, HELP_MENU, WIZARD_MENU } from "../commands";
import type { BarMenu, MenuEntry } from "../menu-bar";

/** What the game page's menus show and do. */
export interface MenuPage {
  /** The core waits for a command, which the command menus send. */
  commanding: boolean;
  /** One of the page's own dialogs is open, over which nothing else opens. */
  ownDialog: boolean;
  /** The core is asking something. */
  asking: boolean;
  replaying: boolean;
  gameOver: boolean;
  wizard: boolean;
  runCommand(name: string): void;
  newGame(): void;
  /** Only while the game waits for a command, has ended, or replays, so no question comes up over the panel. */
  settingsAllowed: boolean;
  openSettings(): void;
  soundOn: boolean;
  setSoundOn(on: boolean): void;
  about(): void;
  ascii: boolean;
  /** Absent while ASCII mode can't be switched. */
  toggleAscii?: (on: boolean) => void;
  centerHero: boolean;
  setCenterHero(on: boolean): void;
  zoom(step: -1 | 0 | 1): void;
  fit: boolean;
  setFit(on: boolean): void;
  textSize: number;
  setTextSize(size: number, save: boolean): void;
  showInventory: boolean;
  setShowInventory(show: boolean): void;
  showToolbar: boolean;
  setShowToolbar(show: boolean): void;
  showMinimap: boolean;
  setShowMinimap(show: boolean): void;
}

/** The game page's menu bar, as Cocoa's. */
export function gameMenus(page: MenuPage): BarMenu[] {
  const { ascii, toggleAscii: toggle, textSize } = page;
  const command = (item: CommandItem | null): MenuEntry | null =>
    item && {
      title: item.title,
      key: item.key,
      indent: item.indent,
      disabled: !page.commanding || page.ownDialog,
      run: () => page.runCommand(item.command),
    };
  return [
    {
      title: "Game",
      entries: [
        ...GAME_MENU.slice(0, 1).map(command),
        { title: "Settings…", disabled: !page.settingsAllowed, run: page.openSettings },
        { title: "Play Sounds", checked: page.soundOn, run: () => page.setSoundOn(!page.soundOn) },
        ...GAME_MENU.slice(1).map(command),
        null,
        { title: "New Game", disabled: !page.replaying && !page.gameOver, run: page.newGame },
      ],
    },
    {
      title: "View",
      entries: [
        { title: "Use ASCII Mode", checked: ascii, disabled: !toggle, run: () => toggle?.(!ascii) },
        null,
        { title: "Center on Hero", checked: page.centerHero, run: () => page.setCenterHero(!page.centerHero) },
        null,
        { title: "Zoom In", key: "⌘=", run: () => page.zoom(1) },
        { title: "Zoom Out", key: "⌘-", run: () => page.zoom(-1) },
        { title: "Actual Size", key: "⌘0", run: () => page.zoom(0) },
        { title: "Zoom to Fit", checked: page.fit, run: () => page.setFit(!page.fit) },
        null,
        { title: "Bigger Text", key: "⌥⌘=", disabled: biggerTextSize(textSize) === textSize, run: () => page.setTextSize(biggerTextSize(textSize), true) },
        { title: "Smaller Text", key: "⌥⌘-", disabled: smallerTextSize(textSize) === textSize, run: () => page.setTextSize(smallerTextSize(textSize), true) },
        { title: "Default Text Size", disabled: textSize === DEFAULT_TEXT_SIZE, run: () => page.setTextSize(DEFAULT_TEXT_SIZE, true) },
        null,
        { title: page.showInventory ? "Hide Inventory" : "Show Inventory", key: "⌃⌘S", run: () => page.setShowInventory(!page.showInventory) },
        { title: page.showToolbar ? "Hide Toolbar" : "Show Toolbar", run: () => page.setShowToolbar(!page.showToolbar) },
        { title: page.showMinimap ? "Hide Minimap" : "Show Minimap", run: () => page.setShowMinimap(!page.showMinimap) },
      ],
    },
    // only in a debug-mode game, as Cocoa shows it
    ...(page.wizard ? [...COMMAND_MENUS, WIZARD_MENU] : COMMAND_MENUS).map((menu) => ({ title: menu.title, entries: menu.items.map(command) })),
    {
      title: "Help",
      entries: [
        ...HELP_MENU.map(command),
        null,
        { title: "NetHack Wiki", run: () => window.open(WIKI_URL, "_blank", "noopener") },
        { title: "Discord", run: () => window.open(DISCORD_URL, "_blank", "noopener") },
        null,
        // only while the game waits for a command or has ended, so no question comes up over it
        { title: "About NetHack", disabled: (!page.commanding && !page.gameOver) || page.ownDialog, run: page.about },
      ],
    },
  ];
}
