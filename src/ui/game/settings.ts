import type { SoundPackId } from "../../port/sound-packs";
import { importedTileSet, TILE_SETS, type TileSet } from "../../port/tilesets";
import { keptThisVisitOnly } from "../imported-tiles";
import { sameTileSet } from "./tile-sets";

export type SettingsTab = "sound" | "display" | "help" | "nethack";

/** What the Settings panel shows and changes; each change takes effect, and is kept, at once. */
export interface SettingsPage {
  soundOn: boolean;
  setSoundOn(on: boolean): void;
  soundPack: SoundPackId;
  setSoundPack(id: SoundPackId): void;
  effects: boolean;
  setEffects(on: boolean): void;
  effectsVolume: number;
  ambience: boolean;
  setAmbience(on: boolean): void;
  ambienceVolume: number;
  setVolume(which: "effects" | "ambience", volume: number): void;
  playSample(): void;
  restoreSoundDefaults(): void;

  ascii: boolean;
  /** Absent while ASCII mode can't be switched. */
  toggleAscii?: (on: boolean) => void;
  tileSet: TileSet;
  imported: string[];
  setTileSet(set: TileSet, save: boolean): void;
  importTileSet(): void;
  removeTileSet(set: TileSet): void;
  /** Absent while a font can't be chosen. */
  chooseFont?: () => void;
  combatNumbers: boolean;
  setCombatNumbers(on: boolean): void;
  statusChanges: boolean;
  setStatusChanges(on: boolean): void;
  xpGained: boolean;
  setXpGained(on: boolean): void;
  statusAuras: boolean;
  setStatusAuras(on: boolean): void;
  animateAttacks: boolean;
  setAnimateAttacks(on: boolean): void;
  animateDeaths: boolean;
  setAnimateDeaths(on: boolean): void;
  animateMovement: boolean;
  setAnimateMovement(on: boolean): void;
  restoreDisplayDefaults(): void;

  hints: { show: boolean; anySeen: boolean; setShow(on: boolean): void; reset(): void };

  /** The game's options file; false back from saving if the browser wouldn't keep it. */
  options(): string;
  saveOptions(text: string): boolean;
}

export interface TileChoice {
  title: string;
  set: TileSet;
  chosen: boolean;
  /** Kept as the choice for next time; not a set the browser keeps only until the page closes, which the next page couldn't load. */
  keep: boolean;
}

/** The tile sets to draw the map in, the shipped ones first; one chosen only while the map isn't ASCII. */
export function tileChoices(page: Pick<SettingsPage, "ascii" | "tileSet" | "imported">): TileChoice[] {
  return [...TILE_SETS, ...page.imported.map(importedTileSet)].map((set) => ({
    title: set.imported ? (keptThisVisitOnly(set.file) ? `${set.file} (until you close this page)` : set.file) : `${set.title} Tiles`,
    set,
    chosen: !page.ascii && sameTileSet(set, page.tileSet),
    keep: !(set.imported && keptThisVisitOnly(set.file)),
  }));
}

const TAB_KEY = "nethack.settingsTab";
const TABS: SettingsTab[] = ["sound", "display", "help", "nethack"];

export function savedTab(): SettingsTab {
  try {
    const saved = localStorage.getItem(TAB_KEY);
    if (TABS.includes(saved as SettingsTab)) return saved as SettingsTab;
  } catch {}
  return "sound";
}

export function saveTab(tab: SettingsTab): void {
  try {
    localStorage.setItem(TAB_KEY, tab);
  } catch {}
}
