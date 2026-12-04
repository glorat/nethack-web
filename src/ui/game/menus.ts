import { WIKI_URL } from "../../port/describe";
import { SOUND_PACKS, type SoundPackId, soundPack } from "../../port/sound-packs";
import { biggerTextSize, DEFAULT_TEXT_SIZE, smallerTextSize } from "../../port/textsize";
import { importedTileSet, TILE_SETS, type TileSet } from "../../port/tilesets";
import { COMMAND_MENUS, type CommandItem, GAME_MENU, HELP_MENU, WIZARD_MENU } from "../commands";
import { keptThisVisitOnly } from "../imported-tiles";
import type { BarMenu, MenuEntry } from "../menu-bar";
import { sameTileSet } from "./tile-sets";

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
  editSettings(): void;
  about(): void;
  chooseFont(): void;
  ascii: boolean;
  /** Absent while ASCII mode can't be switched. */
  toggleAscii?: (on: boolean) => void;
  tileSet: TileSet;
  imported: string[];
  setTileSet(set: TileSet, save: boolean): void;
  importTileSet(): void;
  removeTileSet(set: TileSet): void;
  centerHero: boolean;
  setCenterHero(on: boolean): void;
  zoom(step: -1 | 0 | 1): void;
  fit: boolean;
  setFit(on: boolean): void;
  combatNumbers: boolean;
  setCombatNumbers(on: boolean): void;
  animateAttacks: boolean;
  setAnimateAttacks(on: boolean): void;
  animateDeaths: boolean;
  setAnimateDeaths(on: boolean): void;
  soundPack: SoundPackId;
  setSoundPack(id: SoundPackId): void;
  ambience: boolean;
  setAmbience(on: boolean): void;
  textSize: number;
  setTextSize(size: number, save: boolean): void;
  showInventory: boolean;
  setShowInventory(show: boolean): void;
  showToolbar: boolean;
  setShowToolbar(show: boolean): void;
  showMinimap: boolean;
  setShowMinimap(show: boolean): void;
  hints: { show: boolean; anySeen: boolean; setShow(on: boolean): void; reset(): void };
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
        // not over a question, whose keys the editor's text would answer
        { title: "Game Settings…", disabled: page.asking || page.ownDialog, run: page.editSettings },
        ...GAME_MENU.slice(1).map(command),
        null,
        { title: "New Game", disabled: !page.replaying && !page.gameOver, run: page.newGame },
      ],
    },
    {
      title: "View",
      entries: [
        { title: "Use ASCII Mode", checked: ascii, disabled: !toggle, run: () => toggle?.(!ascii) },
        ...[...TILE_SETS, ...page.imported.map(importedTileSet)].map((set) => ({
          title: set.imported ? (keptThisVisitOnly(set.file) ? `${set.file} (until you close this page)` : set.file) : `${set.title} Tiles`,
          checked: !ascii && sameTileSet(set, page.tileSet),
          indent: true,
          // choosing tiles is choosing to see them, which waits as switching ASCII mode does
          disabled: ascii && !toggle,
          run: () => {
            page.setTileSet(set, !(set.imported && keptThisVisitOnly(set.file)));
            if (ascii) toggle?.(false);
          },
        })),
        { title: "Import Tile Set…", disabled: ascii && !toggle, run: page.importTileSet },
        ...(page.tileSet.imported && !ascii ? [{ title: `Remove "${page.tileSet.file}"...`, run: () => page.removeTileSet(page.tileSet) }] : []),
        {
          title: "Choose Font…",
          // it switches to ASCII mode, and no question should come up over it
          disabled: (!ascii && !toggle) || (!page.commanding && !page.gameOver) || page.ownDialog,
          run: page.chooseFont,
        },
        null,
        { title: "Center on Hero", checked: page.centerHero, run: () => page.setCenterHero(!page.centerHero) },
        null,
        { title: "Zoom In", key: "⌘=", run: () => page.zoom(1) },
        { title: "Zoom Out", key: "⌘-", run: () => page.zoom(-1) },
        { title: "Actual Size", key: "⌘0", run: () => page.zoom(0) },
        { title: "Zoom to Fit", checked: page.fit, run: () => page.setFit(!page.fit) },
        null,
        { title: "Show Combat Numbers", checked: page.combatNumbers, run: () => page.setCombatNumbers(!page.combatNumbers) },
        { title: "Animate Attacks", checked: page.animateAttacks, run: () => page.setAnimateAttacks(!page.animateAttacks) },
        { title: "Animate Deaths", checked: page.animateDeaths, run: () => page.setAnimateDeaths(!page.animateDeaths) },
        null,
        ...SOUND_PACKS.map((pack) => ({ title: pack.title, checked: page.soundPack === pack.id, run: () => page.setSoundPack(pack.id) })),
        { title: "Level Ambience", checked: page.ambience, disabled: !soundPack(page.soundPack).loop, run: () => page.setAmbience(!page.ambience) },
        null,
        { title: "Bigger Text", key: "⌥⌘=", disabled: biggerTextSize(textSize) === textSize, run: () => page.setTextSize(biggerTextSize(textSize), true) },
        { title: "Smaller Text", key: "⌥⌘-", disabled: smallerTextSize(textSize) === textSize, run: () => page.setTextSize(smallerTextSize(textSize), true) },
        { title: "Default Text Size", disabled: textSize === DEFAULT_TEXT_SIZE, run: () => page.setTextSize(DEFAULT_TEXT_SIZE, true) },
        null,
        { title: page.showInventory ? "Hide Inventory" : "Show Inventory", key: "⌃⌘S", run: () => page.setShowInventory(!page.showInventory) },
        { title: page.showToolbar ? "Hide Toolbar" : "Show Toolbar", run: () => page.setShowToolbar(!page.showToolbar) },
        { title: page.showMinimap ? "Hide Minimap" : "Show Minimap", run: () => page.setShowMinimap(!page.showMinimap) },
        { title: page.hints.show ? "Hide Hints" : "Show Hints", run: () => page.hints.setShow(!page.hints.show) },
        { title: "Reset Hints", disabled: !page.hints.anySeen, run: page.hints.reset },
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
        null,
        // only while the game waits for a command or has ended, so no question comes up over it
        { title: "About NetHack", disabled: (!page.commanding && !page.gameOver) || page.ownDialog, run: page.about },
      ],
    },
  ];
}
