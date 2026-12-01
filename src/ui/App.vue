<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from "vue";
import { GameClient, ShadowClient } from "../client";
import { WIKI_URL } from "../port/describe";
import { commandToRun, listCommands } from "../port/extcmd";
import { ArrowChords, commandInputKey, keyCode, takeLine, type KeyLike } from "../port/keys";
import { playerName, savedName } from "../port/name";
import { BASE_OPTIONS, configFile, keptOption, OPTIONS_KEY, savedOptions, savedOptionsFile, saveOptions as keepOptions } from "../port/options";
import { applyEvents, initialState, nextBatch } from "../port/state";
import { biggerTextSize, DEFAULT_TEXT_SIZE, nearestTextSize, smallerTextSize, textSizeFromOptions } from "../port/textsize";
import type { Answer, GameRequest, ReplayProgress, ShadowStatus } from "../protocol";
import { buildDebugPackage, debugPackageName, namedBones } from "../port/debug-package";
import { isHighScoreList } from "../port/high-score-list";
import { homeAddress, placeOf, playAddress } from "../port/modes";
import { lastGame } from "../offline/last-game";
import { offlineMode } from "../offline/ui/mode";
import { downloadRecording, downloadText, lastTurnIn, replayable } from "../port/recording";
import { shadowWanted } from "../port/shadow";
import { onlineMode } from "../online/ui/mode";
import { watchedGame } from "../online/results";
import { type Chapter, loadChapters, startingPoint } from "../online/story";
import { finishedGameRecording } from "../online/server/api";
import { DEFAULT_TILE_SET, importedTileSet, TILE_SETS, type TileSet, tileSetFileName, tileSetNamed } from "../port/tilesets";
import { loadImportedSheet, loadTileSheet, type TileSheet } from "../tiles";
import { forgetTileSet, importedTileSets, keepTileSet, keptThisVisitOnly, tileSetFile } from "./imported-tiles";
import { beep, wakeBeep } from "./beep";
import type { AsciiFont } from "./ascii";
import AboutDialog from "./dialogs/AboutDialog.vue";
import DirectionDialog from "./dialogs/DirectionDialog.vue";
import ExtCommandDialog from "./dialogs/ExtCommandDialog.vue";
import FontDialog from "./dialogs/FontDialog.vue";
import { FONT_SIZES } from "./dialogs/font-sizes";
import GameOverDialog from "./dialogs/GameOverDialog.vue";
import InputDialog from "./dialogs/InputDialog.vue";
import MenuDialog from "./dialogs/MenuDialog.vue";
import GameSettingsDialog from "./dialogs/GameSettingsDialog.vue";
import PlayerDialog from "./dialogs/PlayerDialog.vue";
import TextDialog from "./dialogs/TextDialog.vue";
import YesNoDialog from "./dialogs/YesNoDialog.vue";
import CancelAction from "./CancelAction.vue";
import ComingBackPanel from "./ComingBackPanel.vue";
import EquipmentView from "./EquipmentView.vue";
import InventoryView from "./InventoryView.vue";
import QuickActions from "./QuickActions.vue";
import { keyLike } from "./keyevent";
import { type FinishedScore, type PageMode, SAVED_FAREWELL } from "./mode";
import MapView from "./MapView.vue";
import type { BarMenu, MenuEntry } from "./menu-bar";
import MenuBar from "./MenuBar.vue";
import { COMMAND_MENUS, type CommandItem, GAME_MENU, HELP_MENU, WIZARD_MENU } from "./commands";
import { leavesDungeon } from "../port/hints";
import { HINTS_KEY, useHints } from "./hints";
import MessageView from "./MessageView.vue";
import { REPLAY_SPEEDS } from "./replay-bar";
import ReplayBar from "./ReplayBar.vue";
import ShadowBar from "./ShadowBar.vue";
import StatsView from "./StatsView.vue";
import TipPopover from "./TipPopover.vue";

const props = defineProps<{
  /** The recording of the game this page just played, to replay in place of what the address asks for. */
  handedOver?: string;
}>();
/** replay: replays the game this page just played: this App goes, and another comes with `handedOver`. */
const emit = defineEmits<{ replay: [text: string] }>();

const TILE_SET_KEY = "nethack.tileSet";
/** How long a game coming back can take before the page says so. */
const COMING_BACK_AFTER_MS = 500;
// before an imported set's name in TILE_SET_KEY, so one named like a shipped set stays the player's
const IMPORTED_PREFIX = "imported:";

function savedTileSet(): TileSet {
  try {
    const saved = localStorage.getItem(TILE_SET_KEY) ?? "";
    if (saved.startsWith(IMPORTED_PREFIX)) return importedTileSet(saved.slice(IMPORTED_PREFIX.length));
    return tileSetNamed(saved) ?? DEFAULT_TILE_SET;
  } catch {
    return DEFAULT_TILE_SET;
  }
}

function sameTileSet(a: TileSet, b: TileSet): boolean {
  return a.file === b.file && !!a.imported === !!b.imported;
}
const MAP_CELLS = [16, 24, 32, 48, 64];
const ZOOM_KEY = "nethack.mapCell";
const DEFAULT_CELL = 32;
// with Cmd or Ctrl, as Cocoa's View menu has them; 0 is back to the starting size
const ZOOM_KEYS: Record<string, -1 | 0 | 1> = { "=": 1, "+": 1, "-": -1, "0": 0 };
const ASCII_KEY = "nethack.asciiMap";
const ASCII_FONT_KEY = "nethack.asciiFont";
const INVENTORY_KEY = "nethack.showInventory";
const TOOLBAR_KEY = "nethack.showToolbar";
const CENTER_HERO_KEY = "nethack.centerHero";
const INVENTORY_WIDTH_KEY = "nethack.inventoryWidth";
const TEXT_SIZE_KEY = "nethack.textSize";
// only the game and watch pages load this, so anywhere else is taken as offline, which reaches nothing
const PLACE = placeOf(location.pathname) ?? { mode: "offline", page: "play" };
const LANDING_PATH = homeAddress(PLACE.mode);
// online, the core's list holds only this browser's games, while the site's high scores hold everyone's
const unshown = (request: GameRequest) => PLACE.mode === "online" && request.kind === "text" && isHighScoreList(request.lines);
// with Cmd or Ctrl and Option, as Cocoa's View menu has them; 0 is back to the default
const TEXT_SIZE_KEYS: Record<string, (size: number) => number> = {
  Equal: biggerTextSize,
  Minus: smallerTextSize,
  Digit0: () => DEFAULT_TEXT_SIZE,
};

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

function zoomed(cell: number, step: -1 | 0 | 1): number {
  if (step === 0) return DEFAULT_CELL;
  return MAP_CELLS[Math.min(MAP_CELLS.length - 1, Math.max(0, MAP_CELLS.indexOf(cell) + step))];
}

function savedAscii(): boolean {
  try {
    return localStorage.getItem(ASCII_KEY) === "1";
  } catch {
    return false;
  }
}

function saveAscii(on: boolean) {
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

interface Pending {
  id: number;
  request: Exclude<GameRequest, { kind: "key" } | { kind: "poskey" }>;
  /** Text typed ahead into a # or getlin prompt. */
  typed?: string;
}

/** Keeps the address naming the chapter the replay was sent to, or nothing once it's sent elsewhere. */
function movedTo(line: number | null): void {
  const address = new URL(location.href);
  for (const name of ["line", "turn", "play"]) address.searchParams.delete(name);
  if (line !== null) address.searchParams.set("line", String(line));
  if (address.href !== location.href) history.replaceState(history.state, "", address);
}

// the address asks for a replay, in place of playing: of the last finished game here, or of an online game from the server
const watched = PLACE.mode === "online" && PLACE.page === "watch" ? watchedGame(location.search) : null;
const replay = shallowRef<{ text: string | null; loading?: boolean } | null>(
  props.handedOver !== undefined ? { text: props.handedOver } : PLACE.page !== "watch" ? null : PLACE.mode === "online" ? { text: null, loading: !!watched } : { text: lastGame() },
);
const chapters = shallowRef<Chapter[]>([]);
if (watched) loadChapters(watched).then((c) => (chapters.value = c), (e) => console.warn("couldn't load the game's chapters", e));
if (watched && props.handedOver === undefined)
  finishedGameRecording(watched).then(
    (text) => (replay.value = { text }),
    (e) => {
      console.warn("couldn't fetch the game to watch", e);
      replay.value = { text: null };
    },
  );
const replayProgress = shallowRef<ReplayProgress>({ turn: 0, line: 0, playing: true, seeking: false, ended: null });
const replaySpeed = ref(REPLAY_SPEEDS[0].turnsPerSecond);
const replayLastTurn = computed(() => (replay.value?.text && lastTurnIn(replay.value.text)) || 0);
/** The game's recording, once it has ended. */
const recorded = ref<string | null>(null);
/** A finished game's score, on its way from when it was asked for, as long as it's expected to take. */
const scoring = shallowRef<{ startedAt: number; expectedMs: number; preview?: number; score: FinishedScore | null } | null>(null);
// a developer's option: a second core follows the game by its recording, to catch one that would replay differently
let shadow: ShadowClient | null = null;
/** The player has gone on from the end of the game, to replay it here. */
let replayingEnd = false;
let shadowRecording = "";
const shadowStatus = shallowRef<ShadowStatus | null>(null);
const shadowing = !replay.value && shadowWanted();
const notice = ref<string | null>(null);
const setNotice = (text: string | null) => (notice.value = text);
const mode: PageMode | null = replay.value ? null : PLACE.mode === "online" ? onlineMode(setNotice) : offlineMode(setNotice);
const gameLost = ref(false);
let unseen = !!mode?.dropsUnseenKeys;
const sheet = shallowRef<TileSheet | null>(null);
const state = shallowRef(initialState());
// shown only once the wait is long enough to notice, so a quick return doesn't flash it
const comingBackShown = ref(false);
watch(
  () => state.value.comingBack !== null,
  (comingBack, _, onCleanup) => {
    if (!comingBack) return void (comingBackShown.value = false);
    const timer = setTimeout(() => (comingBackShown.value = true), COMING_BACK_AFTER_MS);
    onCleanup(() => clearTimeout(timer));
  },
  { immediate: true },
);
const pending = shallowRef<Pending | null>(null);
const playing = ref(false);
const cell = ref(savedCell());
const editingOptions = ref(false);
const about = ref(false);
const choosingFont = ref(false);
const asciiFont = shallowRef(savedAsciiFont());
// the browser's own dialogs, during which the game hears no keys
const ownDialog = computed(() => editingOptions.value || about.value || choosingFont.value);
/** False if the browser wouldn't keep it, which the editor says. */
const saveOptions = (text: string | null): boolean => {
  if (text !== null && !keepOptions(text)) return false;
  editingOptions.value = false;
  return true;
};
// settings are saved as they change, as a reload can come before anything later
const zoom = (step: -1 | 0 | 1) => {
  const next = zoomed(cell.value, step);
  cell.value = next;
  try {
    localStorage.setItem(ZOOM_KEY, String(next));
  } catch {}
};
const showInventory = ref(savedShowInventory());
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
const optionsTextSize = (size: number, atStart: boolean) => {
  const next = textSizeFromOptions(size, atStart, savedTextSize());
  if (next !== null) setTextSize(next, false);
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
const centerHero = ref(savedCenterHero());
const setCenterHero = (on: boolean) => {
  centerHero.value = on;
  try {
    localStorage.setItem(CENTER_HERO_KEY, on ? "1" : "0");
  } catch {}
};
// what the hero can do where they stand, as of the last command prompt
const hereActions = ref("");
const hints = useHints(
  () => !replay.value && state.value.gameOver === null,
  () => state.value.status.hero_kind?.text ?? "",
);
provide(HINTS_KEY, hints);
const { open: hintOpen } = hints.toggletip;
// what a hint was opened on may have gone
watch([state, hereActions, showToolbar], hints.toggletip.sync, { flush: "post" });
const setShowInventory = (show: boolean) => {
  showInventory.value = show;
  try {
    localStorage.setItem(INVENTORY_KEY, show ? "1" : "0");
  } catch {}
};
// the core's options menu can switch it too, which comes back as state.asciiMap
const ascii = computed(() => state.value.asciiMap ?? savedAscii());
// non-zero only while the core waits for a command with no keys queued
let inventoryKey = 0;
let pendingPick: string | null = null;
// keys typed while the core is busy: each goes to the next thing that asks, as in tty
let typeAhead: KeyLike[] = [];
const chords = new ArrowChords();
const waiting = ref(false);
// the core's direction keys while it waits for a key, which arrows and the keypad type
let directions = "";
let answered = 0;

const show = (p: Pending | null) => (pending.value = p);

// the extended command key while the core waits for a command, with no keys typed ahead: the menu
// bar's commands are only for then, and run as that key and the command's name
let commandKey = 0;
const commanding = ref(false);
const wizard = ref(false);
const setCommandKey = (key: number) => {
  commandKey = key;
  commanding.value = key !== 0;
};
let pendingCommand: string | null = null;
let repeatKey = 0;
const runCommand = (name: string) => {
  if (!commandKey || pending.value) return;
  // as an extended command it would clear the command it repeats
  if (name === "repeat" && repeatKey) return sendCode(repeatKey);
  pendingCommand = name;
  sendCode(commandKey);
};
// #hereaction, then the action's name for the line it asks for
const runHereAction = (name: string) => {
  if (!commandKey || pending.value) return beep();
  const key = (k: string) => ({ key: k, ctrlKey: false, altKey: false, metaKey: false });
  typeAhead.push(...[...name].map(key), key("Enter"));
  runCommand("hereaction");
};

const sendCode = (code: number) => {
  waiting.value = false;
  inventoryKey = 0;
  setCommandKey(0);
  state.value = nextBatch(state.value);
  client.key(code);
};

const sendKey = (k: KeyLike) => {
  const code = directions ? commandInputKey(k, directions) : keyCode(k);
  if (code !== null) sendCode(code);
};

const client = new GameClient({
  events: (events) => {
    state.value = applyEvents(state.value, events);
    mode?.events(events);
    for (const e of events) {
      if (e.type === "bell") beep();
      if (e.type === "game_lost") gameLost.value = true;
      if (e.type === "text_size") optionsTextSize(e.size, e.atStart);
      // a replayed game's options are its player's, not to be kept as this one's
      if (e.type === "options_file" && !replay.value)
        try {
          localStorage.setItem(OPTIONS_KEY, savedOptionsFile(e.text, BASE_OPTIONS));
        } catch {}
      if (e.type === "keep_option" && !replay.value) keepOptions(keptOption(savedOptions(), e.option));
      if (e.type === "recording") {
        mode?.finished(e.text);
        recorded.value = e.text;
        const asked = replay.value ? null : mode?.score?.();
        if (asked) {
          scoring.value = { startedAt: Date.now(), expectedMs: asked.expectedMs, ...(asked.preview === undefined ? {} : { preview: asked.preview }), score: null };
          void asked.score.then(async (score) => {
            scoring.value = scoring.value && { ...scoring.value, score };
            // a scored game's own page is where it ends, unless the player is already watching it here
            if (score.kind !== "scored" || replayingEnd) return;
            await mode?.leaving();
            if (!replayingEnd) location.assign(score.address);
          });
        }
      }
      if (e.type === "recorded_before") {
        shadowRecording = e.text;
        shadow?.before(e.text);
      }
      if (e.type === "recorded" && shadow) {
        if (e.lines.length) shadowRecording += `${e.lines.join("\n")}\n`;
        shadow.lines(e.lines, e.atPrompt);
      }
    }
  },
  seedWanted: (id, turn) => {
    void mode?.seed(turn).then((answer) => answer && client.seedReply(id, answer));
  },
  request: (id, request) => {
    if (unseen) {
      unseen = false;
      typeAhead = [];
    }
    // a pick is for the menu the inventory key opens next, or nothing
    const letter = pendingPick;
    pendingPick = null;
    // a command for a prompt that didn't come is for none
    const command = pendingCommand;
    pendingCommand = null;
    if (request.kind === "key" || request.kind === "poskey") {
      directions = request.kind === "poskey" ? request.directions : "";
      const next = typeAhead.shift();
      if (next) return sendKey(next);
      waiting.value = true;
      inventoryKey = request.kind === "poskey" ? request.inventoryKey : 0;
      setCommandKey(request.kind === "poskey" ? request.commandKey : 0);
      repeatKey = request.kind === "poskey" ? request.repeatKey : 0;
      if (request.kind === "poskey" && request.commandKey) hereActions.value = request.hereActions;
      if (request.kind === "poskey") wizard.value = request.wizard;
      return;
    }
    waiting.value = false;
    inventoryKey = 0;
    setCommandKey(0);
    if (unshown(request)) return client.answer(id, { kind: "text" });
    // an arrow held as a dialog opens is its first key, as it was before chords
    typeAhead.push(...chords.up());
    if (command && request.kind === "ext_cmd") return client.answer(id, { kind: "ext_cmd", index: request.commands.find((c) => c.name === command)?.index ?? -1 });
    if (request.kind === "ext_cmd" || request.kind === "getlin") {
      const line = takeLine(typeAhead);
      if (line.end === "escape") return client.answer(id, request.kind === "getlin" ? { kind: "getlin", text: null } : { kind: "ext_cmd", index: -1 });
      if (line.end === "return") {
        if (request.kind === "getlin") return client.answer(id, { kind: "getlin", text: line.text });
        const run = commandToRun(request.commands, line.text, listCommands(request.commands, line.text)[0]);
        return client.answer(id, { kind: "ext_cmd", index: run?.index ?? -1 });
      }
      return show({ id, request, typed: line.text });
    }
    if (letter && request.kind === "menu") {
      const item = request.items.find((i) => i.identifier !== 0 && i.accelerator === letter);
      if (item) {
        client.answer(id, { kind: "menu", selection: [{ identifier: item.identifier, count: -1 }] });
        return;
      }
    }
    show({ id, request });
  },
  replay: (message) => {
    if (message.type === "replay_prompt") {
      const r = message.request;
      show(r && r.kind !== "key" && r.kind !== "poskey" && !unshown(r) ? { id: 0, request: r } : null);
    } else if (message.type === "replay_state") state.value = message.state;
    else replayProgress.value = message.progress;
  },
});
onBeforeUnmount(() => {
  client.stop();
  shadow?.stop();
});
const replayHere = (text: string) => {
  replayingEnd = true;
  // what leaving the page would have done, and what it still has to do once the replay's page goes
  mode?.closing();
  window.addEventListener("pagehide", () => mode?.closing());
  history.replaceState(history.state, "", mode!.replayAddress());
  emit("replay", text);
};

const tileSet = shallowRef(savedTileSet());
const imported = shallowRef<string[]>([]);
const listImported = () => importedTileSets().then((sets) => (imported.value = sets));
void listImported();
/** save: chosen in the View menu; tile_file's choice isn't kept, as it is the option's. */
const setTileSet = (set: TileSet, save: boolean) => {
  tileSet.value = set;
  if (save)
    try {
      localStorage.setItem(TILE_SET_KEY, set.imported ? IMPORTED_PREFIX + set.file : set.file);
    } catch {}
};
const say = (text: string) => (state.value = applyEvents(state.value, [{ type: "message", text, attr: 0 }]));
/** forget: the saved choice can't load, so it is replaced, not tried again at every start. */
const tileSetProblem = (name: string, forget: boolean, why?: string) => {
  say(why ?? `The tile set "${name}" can't be used, so the default tile set is shown instead.`);
  setTileSet(DEFAULT_TILE_SET, forget);
};
watch(
  tileSet,
  (set, _, onCleanup) => {
    // a choice made while this one loads wins, whichever arrives first
    let live = true;
    onCleanup(() => (live = false));
    // the saved choice is forgotten only if the set is gone or broken, not if the browser couldn't be asked this time
    let forget = true;
    const loading = set.imported
      ? tileSetFile(set.file).then(
          (file) => {
            if (!file) throw new Error(`The tile set "${set.file}" isn't in this browser any more, so the default tile set is shown instead.`);
            return loadImportedSheet(set.file, file).catch((e: Error) => {
              throw new Error(`The tile set "${set.file}" can't be used, so the default tile set is shown instead. ${e.message}`);
            });
          },
          () => {
            forget = false;
            throw new Error(`The tile set "${set.file}" couldn't be read from this browser just now, so the default tile set is shown instead.`);
          },
        )
      : loadTileSheet(new URL(`${import.meta.env.BASE_URL}tiles/${set.file}`, location.href).href, set.size, set.height ?? set.size);
    loading
      .then((loaded) => live && (sheet.value = loaded))
      .catch((e) => {
        if (!live) return;
        if (set === DEFAULT_TILE_SET) state.value = { ...state.value, error: String(e) };
        else tileSetProblem(set.file, forget, set.imported ? e.message : undefined);
      });
  },
  { immediate: true },
);
// tile_file overrides the menu's choice, as the Guidebook says it overrides the default
watch(
  () => state.value.tileFile,
  (tileFile) => {
    if (tileFile === null) return;
    void importedTileSets().then((mine) => {
      const named = tileSetNamed(tileFile, mine);
      if (named) setTileSet(named, false);
      else tileSetProblem(tileSetFileName(tileFile), false);
    });
  },
);
const importInput = ref<HTMLInputElement | null>(null);
const importTileSets = async (files: File[]) => {
  let chosen: string | null = null;
  for (const file of files) {
    const name = file.name;
    try {
      URL.revokeObjectURL((await loadImportedSheet(name, file)).image.src);
    } catch (e) {
      say(`"${name}" can't be used as a tile set. ${(e as Error).message}`);
      continue;
    }
    if (imported.value.includes(name) && !confirm(`A tile set named "${name}" is already imported. Replace it?`)) continue;
    if (!(await keepTileSet(name, file))) say(`This browser isn't keeping files for this site, so the tile set "${name}" will be gone when you close this page.`);
    chosen = name;
  }
  await listImported();
  if (chosen === null) return;
  // the same set again still has to show its new image
  setTileSet(importedTileSet(chosen), !keptThisVisitOnly(chosen));
  if (ascii.value) toggleAscii.value?.(false);
};
const removeTileSet = async (set: TileSet) => {
  if (!confirm(`Remove the tile set "${set.file}" from this browser?`)) return;
  await forgetTileSet(set.file);
  await listImported();
  if (sameTileSet(tileSet.value, set)) setTileSet(DEFAULT_TILE_SET, true);
};
const chooseFiles = (e: Event) => {
  const input = e.currentTarget as HTMLInputElement;
  const files = [...(input.files ?? [])];
  // so choosing the same file again is still a change
  input.value = "";
  void importTileSets(files);
};

const type = (keys: KeyLike[]) => {
  for (const k of keys) {
    if (waiting.value) sendKey(k);
    else typeAhead.push(k);
  }
};
const onKey = (e: KeyboardEvent) => {
  if (!playing.value || pending.value || replay.value) return;
  const k = keyLike(e);
  if (keyCode(k) === null && k.code !== "Numpad5") return;
  e.preventDefault();
  type(chords.down(k));
};
const onRelease = () => type(chords.up());
onMounted(() => {
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onRelease);
  window.addEventListener("blur", onRelease);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKey);
  window.removeEventListener("keyup", onRelease);
  window.removeEventListener("blur", onRelease);
});

watch(
  () => state.value.asciiMap,
  (on) => {
    if (on !== null && !replay.value) saveAscii(on);
  },
);

// zoom keys, text size keys, Cmd-period and Ctrl-Cmd-S work with a dialog open too, as Cocoa's menu shortcuts do: this listener is
// added before any dialog's, after the menu bar's, and the browser would zoom the page otherwise
const onShortcut = (e: KeyboardEvent) => {
  // not AltGr, which Ctrl+Alt is on Windows and Linux, typing } \\ @ and the like
  const textStep = (e.metaKey || e.ctrlKey) && e.altKey && !e.getModifierState("AltGraph") ? TEXT_SIZE_KEYS[e.code] : undefined;
  if (textStep) {
    e.preventDefault();
    e.stopImmediatePropagation();
    return setTextSize(textStep(textSize.value), true);
  }
  // Cmd-period cancels, as in macOS and iPadOS apps, for keyboards without Esc
  if (e.metaKey && !e.ctrlKey && !e.altKey && e.key === ".") {
    e.preventDefault();
    e.stopImmediatePropagation();
    (e.target ?? window).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
    return;
  }
  // Ctrl-Cmd-S, as Cocoa's View menu has it
  if (e.ctrlKey && e.metaKey && e.key.toLowerCase() === "s") {
    e.preventDefault();
    e.stopImmediatePropagation();
    return setShowInventory(!showInventory.value);
  }
  const step = (e.metaKey || e.ctrlKey) && !e.altKey ? ZOOM_KEYS[e.key] : undefined;
  if (step === undefined) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  zoom(step);
};
watch(playing, (on) => {
  if (!on) return window.removeEventListener("keydown", onShortcut, true);
  // once the menu bar it brings is listening
  void nextTick(() => window.addEventListener("keydown", onShortcut, true));
});
onBeforeUnmount(() => window.removeEventListener("keydown", onShortcut, true));

// keys typed before a dialog opened are its first keys, once its listeners are attached
watch(pending, (p) =>
  nextTick(() => {
    if (p !== pending.value) return;
    // but not these, whose first key could destroy a game the player hasn't been asked about yet
    if (p?.request.kind === "yn" && ["ynr", "yrn"].includes(p.request.choices)) typeAhead = [];
    while (p && pending.value === p && answered !== p.id && typeAhead.length) {
      const k = typeAhead.shift()!;
      window.dispatchEvent(new KeyboardEvent("keydown", { ...k, cancelable: true }));
    }
  }),
);

const answer = (a: Answer) => {
  const p = pending.value;
  // a replay answers its prompts itself
  if (!p || replay.value) return;
  answered = p.id;
  client.answer(p.id, a);
  show(null);
};

const chooseItem = (letter: string) => {
  const key = inventoryKey;
  if (!key || pending.value) return beep();
  inventoryKey = 0;
  setCommandKey(0);
  waiting.value = false;
  pendingPick = letter;
  state.value = nextBatch(state.value);
  client.key(key);
};

const closing = () => mode?.closing();
onMounted(() => window.addEventListener("pagehide", closing));
onBeforeUnmount(() => window.removeEventListener("pagehide", closing));

const start = async (name: string) => {
  wakeBeep();
  playing.value = true;
  const assetBase = new URL(import.meta.env.BASE_URL, location.href).href;
  const options = `name:${name}`;
  const config = configFile(`${BASE_OPTIONS}${ascii.value ? ",ascii_map" : ""}`, savedOptions());
  if (!mode) return;
  const started = await mode.start({ name, assetBase, options, config, shadowed: shadowing });
  if (started) client.start(started);
};

watch(
  [sheet, replay],
  ([loaded, r]) => {
    if (r) {
      if (r.loading) return;
      // one from the server that can't be had says so instead
      if (!r.text) {
        if (!watched) location.replace(LANDING_PATH);
      } else if (loaded && !playing.value) {
        playing.value = true;
        client.replay(new URL(import.meta.env.BASE_URL, location.href).href, r.text, replaySpeed.value);
        // a link to a moment in the game
        const at = watched ? startingPoint(location.search) : null;
        if (at) client.replayControl({ action: "seek", ...at });
      }
      return;
    }
    const name = playerName(new URLSearchParams(location.search).get("name") ?? savedName());
    if (!name) location.replace(LANDING_PATH);
    else if (loaded && !playing.value) {
      if (shadowing) shadow = new ShadowClient(new URL(import.meta.env.BASE_URL, location.href).href, (s) => (shadowStatus.value = s));
      void start(name);
    }
  },
  { immediate: true },
);

// replace: Back from the landing page shouldn't start another game
watch(
  () => state.value.gameOver,
  (over) => {
    if (replay.value || over !== SAVED_FAREWELL) return;
    void mode?.leaving().then(() => location.replace(LANDING_PATH));
  },
);

// absent until the core has read its options, which would overrule a switch made before; and in a replay,
// where the switch is part of the recording
const toggleAscii = computed(() =>
  state.value.status.BL_TITLE && !replay.value
    ? (on: boolean) => {
        state.value = { ...state.value, asciiMap: on };
        saveAscii(on);
        client.asciiMap(on);
      }
    : undefined,
);
const command = (item: CommandItem | null): MenuEntry | null =>
  item && {
    title: item.title,
    key: item.key,
    indent: item.indent,
    disabled: !commanding.value || ownDialog.value,
    run: () => runCommand(item.command),
  };
const menus = computed((): BarMenu[] => {
  const over = state.value.gameOver;
  const isAscii = ascii.value;
  const toggle = toggleAscii.value;
  return [
    {
      title: "Game",
      entries: [
        ...GAME_MENU.slice(0, 1).map(command),
        // not over a question, whose keys the editor's text would answer
        { title: "Game Settings…", disabled: !!pending.value || ownDialog.value, run: () => (editingOptions.value = true) },
        ...GAME_MENU.slice(1).map(command),
        null,
        {
          title: "New Game",
          disabled: !replay.value && over === null,
          // a new online game is chosen at home, where its time zone is
          run: () => (replay.value ? location.assign(PLACE.mode === "online" ? LANDING_PATH : playAddress("offline")) : location.reload()),
        },
      ],
    },
    {
      title: "View",
      entries: [
        { title: "Use ASCII Mode", checked: isAscii, disabled: !toggle, run: () => toggle?.(!isAscii) },
        ...[...TILE_SETS, ...imported.value.map(importedTileSet)].map((set) => ({
          title: set.imported ? (keptThisVisitOnly(set.file) ? `${set.file} (until you close this page)` : set.file) : `${set.title} Tiles`,
          checked: !isAscii && sameTileSet(set, tileSet.value),
          indent: true,
          // choosing tiles is choosing to see them, which waits as switching ASCII mode does
          disabled: isAscii && !toggle,
          run: () => {
            setTileSet(set, !(set.imported && keptThisVisitOnly(set.file)));
            if (isAscii) toggle?.(false);
          },
        })),
        { title: "Import Tile Set…", disabled: isAscii && !toggle, run: () => importInput.value?.click() },
        ...(tileSet.value.imported && !isAscii ? [{ title: `Remove "${tileSet.value.file}"...`, run: () => void removeTileSet(tileSet.value) }] : []),
        {
          title: "Choose Font…",
          // it switches to ASCII mode, and no question should come up over it
          disabled: (!isAscii && !toggle) || (!commanding.value && over === null) || ownDialog.value,
          run: () => (choosingFont.value = true),
        },
        null,
        { title: "Center on Hero", checked: centerHero.value, run: () => setCenterHero(!centerHero.value) },
        null,
        { title: "Zoom In", key: "⌘=", run: () => zoom(1) },
        { title: "Zoom Out", key: "⌘-", run: () => zoom(-1) },
        { title: "Actual Size", key: "⌘0", run: () => zoom(0) },
        null,
        {
          title: "Bigger Text",
          key: "⌥⌘=",
          disabled: biggerTextSize(textSize.value) === textSize.value,
          run: () => setTextSize(biggerTextSize(textSize.value), true),
        },
        {
          title: "Smaller Text",
          key: "⌥⌘-",
          disabled: smallerTextSize(textSize.value) === textSize.value,
          run: () => setTextSize(smallerTextSize(textSize.value), true),
        },
        { title: "Default Text Size", disabled: textSize.value === DEFAULT_TEXT_SIZE, run: () => setTextSize(DEFAULT_TEXT_SIZE, true) },
        null,
        { title: showInventory.value ? "Hide Inventory" : "Show Inventory", key: "⌃⌘S", run: () => setShowInventory(!showInventory.value) },
        { title: showToolbar.value ? "Hide Toolbar" : "Show Toolbar", run: () => setShowToolbar(!showToolbar.value) },
        { title: hints.show.value ? "Hide Hints" : "Show Hints", run: () => hints.setShow(!hints.show.value) },
        { title: "Reset Hints", disabled: !hints.anySeen.value, run: hints.reset },
      ],
    },
    // only in a debug-mode game, as Cocoa shows it
    ...(wizard.value ? [...COMMAND_MENUS, WIZARD_MENU] : COMMAND_MENUS).map((menu) => ({ title: menu.title, entries: menu.items.map(command) })),
    {
      title: "Help",
      entries: [
        ...HELP_MENU.map(command),
        null,
        { title: "NetHack Wiki", run: () => window.open(WIKI_URL, "_blank", "noopener") },
        null,
        // only while the game waits for a command or has ended, so no question comes up over it
        { title: "About NetHack", disabled: (!commanding.value && over === null) || ownDialog.value, run: () => (about.value = true) },
      ],
    },
  ];
});

const fontChosen = (font: AsciiFont | null | undefined) => {
  choosingFont.value = false;
  if (font === undefined) return;
  asciiFont.value = font;
  saveAsciiFont(font);
  // choosing a font is choosing to see it, as in Cocoa
  if (font && !ascii.value) toggleAscii.value?.(true);
};
const downloadDebug = async () => {
  const text = recorded.value ?? shadowRecording;
  const { files, bones } = await client.files(namedBones(text));
  const made = { recording: text, files, bones, shadow: shadowStatus.value };
  downloadText(buildDebugPackage(made), debugPackageName());
};
const replayControl = (control: Parameters<typeof client.replayControl>[0]) => {
  if (control.action === "speed") replaySpeed.value = control.turnsPerSecond;
  // the address names where the replay was sent only while it's there
  if (control.action === "seek" && "turn" in control) movedTo(null);
  client.replayControl(control);
};
const clickMap = (x: number, y: number, button: number) => {
  if (pending.value || state.value.gameOver !== null || replay.value) return;
  waiting.value = false;
  inventoryKey = 0;
  setCommandKey(0);
  state.value = nextBatch(state.value);
  client.click(x, y, button);
};
const describe = (x: number, y: number) => client.describe(x, y);
const showInventoryAgain = () => setShowInventory(true);
const letGo = (id: number) => (state.value = { ...state.value, letGo: id });
const replayAgain = computed(() => {
  const text = recorded.value;
  return text !== null && replayable(text) ? () => replayHere(text) : undefined;
});
const newGame = () => location.reload();
const quit = () => location.replace(LANDING_PATH);
const passOn = (k: KeyLike) => typeAhead.unshift(k);
const textDone = (next?: KeyLike) => {
  if (next) passOn(next);
  answer({ kind: "text" });
};
</script>

<template>
  <div v-if="state.error" class="fatal">{{ state.error }}</div>
  <div v-else-if="watched && replay && !replay.loading && !replay.text" class="fatal">This game can't be watched. If it ended just now, try again in a few minutes. <a :href="LANDING_PATH">Back to the home page</a></div>
  <div v-else-if="gameLost" class="fatal">Sorry, this game can't be brought back. <a :href="mode?.newGameAddress()">Start a new game</a></div>
  <div v-else-if="!sheet" class="loading">Loading tiles…</div>
  <div v-else-if="!playing" class="loading">Loading…</div>
  <div v-else class="app" :data-commanding="commanding || undefined">
    <div v-if="notice" class="server-waiting" role="status">{{ notice }}</div>
    <MenuBar :menus="menus" />
    <input ref="importInput" type="file" accept=".png,.bmp,image/png,image/bmp" multiple hidden @change="chooseFiles" />
    <div class="game">
      <div class="main-area">
        <header class="top">
          <StatsView :fields="state.status" />
          <EquipmentView :equipment="state.equipment" :inventory="state.inventory" :sheet="sheet" @choose="chooseItem" />
          <MessageView :messages="state.messages" :batch="state.batch" :let-go="state.letGo" @let-go="letGo" />
        </header>
        <MapView
          :state="state"
          :sheet="sheet"
          :cell="cell"
          :scale="cell / DEFAULT_CELL"
          :ascii-font="asciiFont"
          :ascii="ascii"
          :center-hero="centerHero"
          :on-ascii="toggleAscii"
          :describe="describe"
          :on-zoom="zoom"
          :on-show-inventory="showInventory ? undefined : showInventoryAgain"
          :on-click="clickMap"
        >
          <template #toolbar>
            <!-- the core waits for a key, but not a command: a map position, say -->
            <CancelAction v-if="waiting && !commanding && !pending && !replay && state.gameOver === null" @cancel="sendCode(27)" />
            <QuickActions
              v-else-if="showToolbar && !replay && state.gameOver === null"
              :names="hereActions"
              :leaves-dungeon="leavesDungeon(state.status.dungeon_name?.text ?? '', Number(state.status.dungeon_level?.text))"
              @run="runHereAction"
            />
          </template>
        </MapView>
      </div>
      <InventoryView v-if="showInventory" :items="state.inventory" :sheet="sheet" :width="sidebarShown" @choose="chooseItem" @hide="setShowInventory(false)" @resize="resizeInventory" />
      <div v-if="!state.started" class="overlay-note">Starting…</div>
      <ComingBackPanel v-if="comingBackShown && state.comingBack" :progress="state.comingBack" :online="mode?.kind === 'online'" />
      <GameOverDialog
        v-if="!replay && state.gameOver !== null && state.gameOver !== SAVED_FAREWELL && !ownDialog"
        :text="state.gameOver"
        :on-new-game="newGame"
        :on-quit="quit"
        :on-replay="replayAgain"
        :scoring="scoring ?? undefined"
      />
      <TipPopover v-if="hintOpen" :open="hintOpen" @dismiss="hints.toggletip.dismiss" @close="hints.toggletip.close" />
      <GameSettingsDialog v-if="editingOptions" :text="savedOptions()" :on-done="saveOptions" />
      <AboutDialog v-if="about" @close="about = false" />
      <FontDialog v-if="choosingFont" :font="asciiFont" @done="fontChosen" />
      <template v-if="pending">
        <template v-if="pending.request.kind === 'yn'">
          <DirectionDialog v-if="pending.request.directions" :query="pending.request.query" :directions="pending.request.directions" @done="(key) => answer({ kind: 'yn', key: key ?? '\x1b' })" />
          <YesNoDialog
            v-else
            :query="pending.request.query"
            :choices="pending.request.choices"
            :default-choice="pending.request.defaultChoice"
            @done="(key, count) => answer({ kind: 'yn', key: key ?? '\x1b', count })"
          />
        </template>
        <InputDialog v-else-if="pending.request.kind === 'getlin'" :query="pending.request.query" :initial="pending.typed" @done="(text) => answer({ kind: 'getlin', text })" />
        <MenuDialog
          v-else-if="pending.request.kind === 'menu'"
          :key="pending.id"
          :how="pending.request.how"
          :prompt="pending.request.prompt"
          :items="pending.request.items"
          :unlisted="pending.request.unlisted"
          :sheet="sheet"
          @done="(selection) => answer({ kind: 'menu', selection })"
        />
        <TextDialog v-else-if="pending.request.kind === 'text'" :lines="pending.request.lines" @done="textDone" />
        <ExtCommandDialog v-else-if="pending.request.kind === 'ext_cmd'" :commands="pending.request.commands" :initial="pending.typed" @done="(index) => answer({ kind: 'ext_cmd', index })" />
        <PlayerDialog v-else-if="pending.request.kind === 'player'" :choices="pending.request.choices" :sheet="sheet" @done="(pick) => answer({ kind: 'player', ...pick })" @quit="quit" />
      </template>
    </div>
    <ShadowBar v-if="shadowing" :status="shadowStatus" @download="downloadDebug" />
    <ReplayBar
      v-if="replay?.text"
      :progress="replayProgress"
      :last-turn="replayLastTurn"
      :turns-per-second="replaySpeed"
      :control="replayControl"
      :chapters="chapters"
      @chapter="({ line }) => movedTo(line)"
      @download="downloadRecording(replay.text!)"
      @exit="quit"
    />
  </div>
</template>
