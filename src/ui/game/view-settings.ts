import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import { DEFAULT_TEXT_SIZE, nearestTextSize, textSizeFromOptions } from "../../port/textsize";
import type { AsciiFont } from "../ascii";
import { FONT_SIZES } from "../dialogs/font-sizes";
import { isSoundPackId, type SoundPackId } from "../../port/sound-packs";

const MAP_CELLS = [16, 24, 32, 48, 64];
const ZOOM_KEY = "nethack.mapCell";
export const DEFAULT_CELL = 32;
const ASCII_KEY = "nethack.asciiMap";
const ASCII_FONT_KEY = "nethack.asciiFont";
const INVENTORY_KEY = "nethack.showInventory";
const TOOLBAR_KEY = "nethack.showToolbar";
const CENTER_HERO_KEY = "nethack.centerHero";
const MINIMAP_KEY = "nethack.showMinimap";
const INVENTORY_WIDTH_KEY = "nethack.inventoryWidth";
const TEXT_SIZE_KEY = "nethack.textSize";
const FIT_KEY = "nethack.zoomToFit";
const NUMBERS_KEY = "nethack.combatNumbers";
const STATUS_CHANGES_KEY = "nethack.statusChanges";
const XP_GAINED_KEY = "nethack.xpGained";
const STATUS_AURAS_KEY = "nethack.statusAuras";
const ATTACKS_KEY = "nethack.animateAttacks";
const DEATHS_KEY = "nethack.animateDeaths";
const MOVEMENT_KEY = "nethack.animateMovement";
const SOUNDS_KEY = "nethack.sounds";
const AMBIENCE_KEY = "nethack.ambience";
const EFFECTS_KEY = "nethack.effects";
const EFFECTS_VOLUME_KEY = "nethack.effectsVolume";
const AMBIENCE_VOLUME_KEY = "nethack.ambienceVolume";
const SOUND_ON_KEY = "nethack.soundOn";
export const DEFAULT_SOUND_PACK: SoundPackId = "modern";

function savedFlag(key: string, unset: boolean): boolean {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? unset : saved === "1";
  } catch {
    return unset;
  }
}

/** As NetHack Modern sets them, ambience under the effects. */
const DEFAULT_VOLUMES = { effects: 100, ambience: 60 };

/** A volume from 0 to 100. */
function savedVolume(key: string, fallback: number): number {
  try {
    const saved = localStorage.getItem(key);
    const volume = saved === null ? NaN : Number(saved);
    if (volume >= 0 && volume <= 100) return volume;
  } catch {}
  return fallback;
}

function saveFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {}
}

/** The size chosen here, if one was: the options decide otherwise. */
function savedTextSize(): number | null {
  try {
    const saved = Number(localStorage.getItem(TEXT_SIZE_KEY));
    if (saved > 0) return nearestTextSize(saved);
  } catch {}
  return null;
}

/** Scales the UI's text, which the stylesheet draws at 13px. */
function applyTextSize(size: number) {
  document.documentElement.style.setProperty("--text-scale", String(size / DEFAULT_TEXT_SIZE));
}
// Cocoa's narrowest sidebar and main area, at the default text size; the stats and messages, which
// grow with the text, sit beside the equipment, which doesn't
const MIN_INVENTORY_WIDTH = 180;
const MIN_MAIN_WIDTH = 637;
const STATS_AND_MESSAGES_WIDTH = 250 + 200;
const EQUIPMENT_WIDTH = 120;

function inventoryWidth(width: number, scale: number): number {
  const main = Math.max(MIN_MAIN_WIDTH, STATS_AND_MESSAGES_WIDTH * scale + EQUIPMENT_WIDTH);
  return Math.round(Math.max(MIN_INVENTORY_WIDTH * scale, Math.min(width, window.innerWidth - main)));
}

function savedInventoryWidth(): number {
  try {
    const saved = Number(localStorage.getItem(INVENTORY_WIDTH_KEY));
    if (saved > 0) return saved;
  } catch {}
  return 300;
}

function savedShowInventory(): boolean {
  try {
    return localStorage.getItem(INVENTORY_KEY) !== "0";
  } catch {
    return true;
  }
}

function savedShowToolbar(): boolean {
  try {
    return localStorage.getItem(TOOLBAR_KEY) !== "0";
  } catch {
    return true;
  }
}

function savedShowMinimap(): boolean {
  try {
    return localStorage.getItem(MINIMAP_KEY) !== "0";
  } catch {
    return true;
  }
}

function savedSoundPack(): SoundPackId {
  try {
    const saved = localStorage.getItem(SOUNDS_KEY);
    if (isSoundPackId(saved)) return saved;
  } catch {}
  return DEFAULT_SOUND_PACK;
}

function savedCenterHero(): boolean {
  try {
    return localStorage.getItem(CENTER_HERO_KEY) === "1";
  } catch {
    return false;
  }
}

function savedCell(): number {
  try {
    const saved = Number(localStorage.getItem(ZOOM_KEY));
    if (MAP_CELLS.includes(saved)) return saved;
  } catch {}
  return DEFAULT_CELL;
}

/** The next size up or down from any size, as one fitted to the window is between steps. */
export function zoomed(cell: number, step: -1 | 0 | 1): number {
  if (step === 0) return DEFAULT_CELL;
  if (step > 0) return MAP_CELLS.find((c) => c > cell) ?? MAP_CELLS[MAP_CELLS.length - 1];
  return MAP_CELLS.filter((c) => c < cell).pop() ?? MAP_CELLS[0];
}

export function savedAscii(): boolean {
  try {
    return localStorage.getItem(ASCII_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveAscii(on: boolean) {
  try {
    localStorage.setItem(ASCII_KEY, on ? "1" : "0");
  } catch {}
}

function savedAsciiFont(): AsciiFont | null {
  try {
    const font = JSON.parse(localStorage.getItem(ASCII_FONT_KEY) ?? "null");
    // a quote would break the CSS font it goes into
    if (typeof font?.family === "string" && /^[^"\\]+$/.test(font.family) && FONT_SIZES.includes(font.size)) return { family: font.family, size: font.size };
  } catch {}
  return null;
}

function saveAsciiFont(font: AsciiFont | null) {
  try {
    if (font) localStorage.setItem(ASCII_FONT_KEY, JSON.stringify(font));
    else localStorage.removeItem(ASCII_FONT_KEY);
  } catch {}
}

/** How the player has the game page laid out: each setting is kept as it changes, as a reload can come before anything later. */
export function useViewSettings() {
  const chosenCell = ref(savedCell());
  const fit = ref(savedFlag(FIT_KEY, false));
  /** The size that fits the whole level in the map's pane, as the map last measured it. */
  const fitCell = ref<number | null>(null);
  const cell = computed(() => (fit.value && fitCell.value ? fitCell.value : chosenCell.value));
  const zoom = (step: -1 | 0 | 1) => {
    const next = zoomed(cell.value, step);
    // already at the end the step goes towards, as a fitted size can be beyond the steps
    if ((step < 0 && next >= cell.value) || (step > 0 && next <= cell.value)) return;
    chosenCell.value = next;
    fit.value = false;
    saveFlag(FIT_KEY, false);
    try {
      localStorage.setItem(ZOOM_KEY, String(next));
    } catch {}
  };
  const setFit = (on: boolean) => {
    fit.value = on;
    saveFlag(FIT_KEY, on);
  };

  const combatNumbers = ref(savedFlag(NUMBERS_KEY, true));
  const statusChanges = ref(savedFlag(STATUS_CHANGES_KEY, true));
  const xpGained = ref(savedFlag(XP_GAINED_KEY, true));
  const statusAuras = ref(savedFlag(STATUS_AURAS_KEY, true));
  const animateAttacks = ref(savedFlag(ATTACKS_KEY, true));
  const animateDeaths = ref(savedFlag(DEATHS_KEY, true));
  const animateMovement = ref(savedFlag(MOVEMENT_KEY, true));
  const soundPack = ref(savedSoundPack());
  const setSoundPack = (id: SoundPackId) => {
    soundPack.value = id;
    try {
      localStorage.setItem(SOUNDS_KEY, id);
    } catch {}
  };
  const ambience = ref(savedFlag(AMBIENCE_KEY, true));
  const setAmbience = (on: boolean) => {
    ambience.value = on;
    saveFlag(AMBIENCE_KEY, on);
  };
  const effects = ref(savedFlag(EFFECTS_KEY, true));
  const setEffects = (on: boolean) => {
    effects.value = on;
    saveFlag(EFFECTS_KEY, on);
  };
  const effectsVolume = ref(savedVolume(EFFECTS_VOLUME_KEY, DEFAULT_VOLUMES.effects));
  const ambienceVolume = ref(savedVolume(AMBIENCE_VOLUME_KEY, DEFAULT_VOLUMES.ambience));
  const setVolume = (which: "effects" | "ambience", volume: number) => {
    const [kept, key] = which === "effects" ? [effectsVolume, EFFECTS_VOLUME_KEY] : [ambienceVolume, AMBIENCE_VOLUME_KEY];
    kept.value = volume;
    try {
      localStorage.setItem(key, String(volume));
    } catch {}
  };
  /** All of the page's sounds, beeps too, whatever else is chosen. */
  const soundOn = ref(savedFlag(SOUND_ON_KEY, true));
  const setSoundOn = (on: boolean) => {
    soundOn.value = on;
    saveFlag(SOUND_ON_KEY, on);
  };
  const restoreSoundDefaults = () => {
    setSoundPack(DEFAULT_SOUND_PACK);
    setEffects(true);
    setAmbience(true);
    setVolume("effects", DEFAULT_VOLUMES.effects);
    setVolume("ambience", DEFAULT_VOLUMES.ambience);
  };
  const setCombatNumbers = (on: boolean) => {
    combatNumbers.value = on;
    saveFlag(NUMBERS_KEY, on);
  };
  const setStatusChanges = (on: boolean) => {
    statusChanges.value = on;
    saveFlag(STATUS_CHANGES_KEY, on);
  };
  const setXpGained = (on: boolean) => {
    xpGained.value = on;
    saveFlag(XP_GAINED_KEY, on);
  };
  const setStatusAuras = (on: boolean) => {
    statusAuras.value = on;
    saveFlag(STATUS_AURAS_KEY, on);
  };
  const setAnimateAttacks = (on: boolean) => {
    animateAttacks.value = on;
    saveFlag(ATTACKS_KEY, on);
  };
  const setAnimateDeaths = (on: boolean) => {
    animateDeaths.value = on;
    saveFlag(DEATHS_KEY, on);
  };
  const setAnimateMovement = (on: boolean) => {
    animateMovement.value = on;
    saveFlag(MOVEMENT_KEY, on);
  };

  const textSize = ref(savedTextSize() ?? DEFAULT_TEXT_SIZE);
  /** save: chosen here, so kept over the options' size; the default forgets the choice, as Cocoa's does. */
  const setTextSize = (size: number, save: boolean) => {
    textSize.value = size;
    applyTextSize(size);
    if (!save) return;
    try {
      if (size === DEFAULT_TEXT_SIZE) localStorage.removeItem(TEXT_SIZE_KEY);
      else localStorage.setItem(TEXT_SIZE_KEY, String(size));
    } catch {}
  };
  applyTextSize(textSize.value);
  /** The size the game's options ask for, as the game starts or the player changes them. */
  const optionsTextSize = (size: number, atStart: boolean) => {
    const next = textSizeFromOptions(size, atStart, savedTextSize());
    if (next !== null) setTextSize(next, false);
  };

  const showInventory = ref(savedShowInventory());
  const setShowInventory = (show: boolean) => {
    showInventory.value = show;
    try {
      localStorage.setItem(INVENTORY_KEY, show ? "1" : "0");
    } catch {}
  };
  // the sidebar is as wide at a bigger text size as its saved width is at the default
  const textScale = computed(() => textSize.value / DEFAULT_TEXT_SIZE);
  const sidebarWidth = ref(savedInventoryWidth());
  // the sidebar's limit follows the window
  const windowWidth = ref(window.innerWidth);
  const resized = () => (windowWidth.value = window.innerWidth);
  onMounted(() => window.addEventListener("resize", resized));
  onBeforeUnmount(() => window.removeEventListener("resize", resized));
  const sidebarShown = computed(() => {
    void windowWidth.value;
    return inventoryWidth(sidebarWidth.value * textScale.value, textScale.value);
  });
  const resizeInventory = (width: number, done: boolean) => {
    const next = inventoryWidth(width, textScale.value) / textScale.value;
    sidebarWidth.value = next;
    if (done)
      try {
        localStorage.setItem(INVENTORY_WIDTH_KEY, String(next));
      } catch {}
  };

  const showToolbar = ref(savedShowToolbar());
  const setShowToolbar = (show: boolean) => {
    showToolbar.value = show;
    try {
      localStorage.setItem(TOOLBAR_KEY, show ? "1" : "0");
    } catch {}
  };
  const showMinimap = ref(savedShowMinimap());
  const setShowMinimap = (show: boolean) => {
    showMinimap.value = show;
    try {
      localStorage.setItem(MINIMAP_KEY, show ? "1" : "0");
    } catch {}
  };
  const centerHero = ref(savedCenterHero());
  const setCenterHero = (on: boolean) => {
    centerHero.value = on;
    try {
      localStorage.setItem(CENTER_HERO_KEY, on ? "1" : "0");
    } catch {}
  };

  const asciiFont = shallowRef(savedAsciiFont());
  const setAsciiFont = (font: AsciiFont | null) => {
    asciiFont.value = font;
    saveAsciiFont(font);
  };

  return {
    cell,
    zoom,
    fit,
    fitCell,
    setFit,
    combatNumbers,
    setCombatNumbers,
    statusChanges,
    setStatusChanges,
    xpGained,
    setXpGained,
    statusAuras,
    setStatusAuras,
    animateAttacks,
    setAnimateAttacks,
    animateDeaths,
    setAnimateDeaths,
    animateMovement,
    setAnimateMovement,
    soundPack,
    setSoundPack,
    ambience,
    setAmbience,
    effects,
    setEffects,
    effectsVolume,
    ambienceVolume,
    setVolume,
    soundOn,
    setSoundOn,
    restoreSoundDefaults,
    textSize,
    setTextSize,
    optionsTextSize,
    showInventory,
    setShowInventory,
    sidebarShown,
    resizeInventory,
    showToolbar,
    setShowToolbar,
    showMinimap,
    setShowMinimap,
    centerHero,
    setCenterHero,
    asciiFont,
    setAsciiFont,
  };
}
