<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { cursorColor } from "../port/cursor";
import { tooltipText, wikiTerm, wikiUrl } from "../port/describe";
import { useTooltip } from "./tooltip";
import { COLNO, ROWNO, type GameState } from "../port/state";
import type { Floater } from "../port/floaters";
import type { Dying } from "../port/dying";
import type { Motion } from "../port/motion";
import type { MapCell } from "../protocol";
import { drawTile, sheetForCell, type TileSheet } from "../tiles";
import { asciiCell, type AsciiFont, drawSymbol, MAP_BACKGROUND } from "./ascii";
import { drawMarks } from "./marks";
import { levelBanner } from "../port/status-header";
import { centerOn, clipAround } from "./scroll";
import petMarkUrl from "./petmark.png";
import type { Viewport } from "../port/minimap";
import { coast } from "../port/slide";
import { walkAt, type Walking } from "../port/walk";

const props = defineProps<{
  state: GameState;
  /** Hits, misses and the hero's damage rising from their squares. */
  floaters: Floater[];
  /** Monsters just killed, fading from their squares. */
  dying: Dying[];
  /** Creatures walking from square to square, while they do. */
  walks: Walking[];
  /** Creatures lunging at what they attack or shaking as they're hurt; drawn only with tiles, as NetHack Modern does. */
  motions: Motion[];
  sheet: TileSheet;
  cell: number;
  /** How far the map is zoomed from its starting size. */
  scale: number;
  ascii: boolean;
  /** Whether the map follows the hero, centering it wherever it overflows. */
  centerHero: boolean;
  /** Whether the hero slides from square to square and the view glides with it. */
  animateMovement: boolean;
  /** The player's choice for the ASCII map, else the default. */
  asciiFont: AsciiFont | null;
  onClick: (x: number, y: number, button: number) => void;
  describe: (x: number, y: number) => Promise<string | null>;
  /** 0 goes back to the starting size. */
  onZoom: (step: -1 | 0 | 1) => void;
  /** Present while the inventory sidebar is hidden. */
  onShowInventory?: () => void;
  /** The part of the map in view, whenever it changes. */
  onView?: (view: Viewport) => void;
  /** Whether to size the map so the whole level fits. */
  fit: boolean;
  /** The cell size at which the whole level fits, while `fit` is on. */
  onFit?: (cell: number) => void;
  onSetFit?: (on: boolean) => void;
}>();
/** `toolbar`: buttons over the map's bottom-left corner; `controls`: more beside the zoom buttons, at the right. */
defineSlots<{ toolbar(): unknown; controls(): unknown }>();

interface ContextMenu {
  x: number;
  y: number;
  left: number;
  top: number;
  /** What to search the wiki for; null while farlook is asked, or when it has nothing to say. */
  term: string | null;
}

// how far a pinch goes for one zoom step, near Cocoa's 0.15 magnification (Safari's scale is times 100)
const PINCH_STEP = 15;

// CLICK_1 / CLICK_2 in the core
const CLICK_PRIMARY = 1;
const CLICK_SECONDARY = 2;

const canvas = ref<HTMLCanvasElement | null>(null);
const scroller = ref<HTMLDivElement | null>(null);
const pane = ref<HTMLDivElement | null>(null);
const { show: showTip, hide: hideTip, shown: tip } = useTooltip();
let hover: { x: number; y: number } | null = null;
const petMark = shallowRef<HTMLImageElement | null>(null);
const menu = shallowRef<ContextMenu | null>(null);
const menuEl = ref<HTMLDivElement | null>(null);

const image = new Image();
image.onload = () => (petMark.value = image);
image.src = petMarkUrl;

const cancelTooltip = () => {
  hover = null;
  hideTip();
};

// what was under the mouse may have moved or gone
watch(() => props.state.map, cancelTooltip);

const text = computed(() => (props.ascii ? asciiCell(props.cell, props.asciiFont, props.scale) : null));
// the Rogue level is drawn as text even with tiles on, in squares the size of the tiles, as Cocoa does
const symbols = computed(() => text.value ?? (props.state.status.rogue_level ? { ...asciiCell(props.cell, null, props.scale), width: props.cell } : null));
/** A square's size in pixels at a given cell size. */
const squareFor = (cell: number) => {
  if (props.ascii) {
    const t = asciiCell(cell, props.asciiFont, (props.scale * cell) / props.cell);
    return { width: t.width, height: t.height };
  }
  if (props.state.status.rogue_level) return { width: cell, height: cell };
  // the map's columns are always `cell` wide; a non-square sheet makes its rows taller
  return { width: cell, height: Math.max(1, Math.round((cell * props.sheet.height) / props.sheet.width)) };
};
const squareSize = computed(() => squareFor(props.cell));
const width = computed(() => squareSize.value.width);
const height = computed(() => squareSize.value.height);
// the pane's size, scroll bars included, as they go once the level fits
const paneSize = shallowRef({ width: 0, height: 0 });
const MIN_FIT = 4;
const MAX_FIT = 64;
const fitCell = computed(() => {
  const { width: w, height: h } = paneSize.value;
  for (let c = MAX_FIT; c > MIN_FIT; c--) {
    const sq = squareFor(c);
    if (COLNO * sq.width <= w && ROWNO * sq.height <= h) return c;
  }
  return MIN_FIT;
});
watch(
  [fitCell, () => props.fit, paneSize],
  () => {
    if (props.fit && paneSize.value.width > 0 && paneSize.value.height > 0) props.onFit?.(fitCell.value);
  },
  { immediate: true },
);
const floaterSize = computed(() => Math.max(9, Math.round(height.value * 0.4)));
// a status's name is smaller than a fight's numbers, so it doesn't compete with them
const statusSize = computed(() => Math.max(9, Math.round(height.value * 0.3)));
const sizeOf = (f: Floater) => (f.kind === "status" || f.kind === "ended" ? statusSize.value : floaterSize.value);
const tiles = computed(() => (text.value ? null : sheetForCell(props.sheet, width.value, height.value)));
// by square, the one that moves there first, while the square still shows that creature; with tiles only, not on the
// Rogue level's text
const moving = computed(() => {
  const bySquare = new Map<number, Motion>();
  if (!tiles.value || symbols.value) return bySquare;
  for (const m of props.motions) {
    const at = m.y * COLNO + m.x;
    if (!bySquare.has(at) && props.state.map[at]?.glyph === m.cell.glyph) bySquare.set(at, m);
  }
  return bySquare;
});

// creatures walking from square to square, as NetHack Modern and NetHack Animated draw a step, each while the square it
// ends on still shows it; with tiles only, as the lunges are
const stillMap = () => !props.animateMovement || matchMedia("(prefers-reduced-motion: reduce)").matches;
const walking = computed(() => {
  const bySquare = new Map<number, Walking>();
  if (!tiles.value || symbols.value || stillMap()) return bySquare;
  for (const w of props.walks) {
    const end = w.path.at(-1)!;
    const at = end.y * COLNO + end.x;
    if (!moving.value.has(at) && props.state.map[at]?.glyph === w.cell.glyph) bySquare.set(at, w);
  }
  return bySquare;
});
const walked = (x: number, y: number) => walking.value.has(y * COLNO + x);
// the time each frame while any creature walks
const frame = ref(performance.now());
let framing = 0;
const nextFrame = () => {
  frame.value = performance.now();
  framing = walking.value.size ? requestAnimationFrame(nextFrame) : 0;
};
watch(
  () => walking.value.size,
  (n) => {
    if (n && !framing) nextFrame();
  },
);
onBeforeUnmount(() => cancelAnimationFrame(framing));
const walkStyle = (w: Walking) => {
  const at = walkAt(w, (frame.value - w.at) / w.ms);
  return { transform: `translate(${at.x * width.value}px, ${at.y * height.value}px)` };
};

// a few words over the map for a moment, a newer one taking an older one's place
const BANNER_MS = 2200;
const banner = shallowRef<{ id: number; title: string; subtitle: string } | null>(null);
let banners = 0;
let bannerEnds = 0;
const showBanner = (title: string, subtitle: string) => {
  banner.value = { id: ++banners, title, subtitle };
  clearTimeout(bannerEnds);
  bannerEnds = window.setTimeout(() => (banner.value = null), BANNER_MS);
};
// the level's name, on arriving at a new one; not on the game's first, or the one it came back on
let levelShown: string | null = null;
// by the core's own description of the level, as the dungeon's name, asked for afresh, can come first
watch(
  () => props.state.status.BL_LEVELDESC?.text ?? "",
  (level) => {
    if (!level) return;
    if (levelShown !== null && level !== levelShown) {
      const { title, subtitle } = levelBanner(level, props.state.status.dungeon_name?.text ?? "");
      showBanner(title, subtitle);
    }
    levelShown = level;
  },
  { immediate: true },
);
onBeforeUnmount(() => clearTimeout(bannerEnds));

// a ring spreading out from a square, as on gaining a level
const RING_MS = 600;
const rings = shallowRef<{ id: number; x: number; y: number }[]>([]);
let ringIds = 0;
const showRing = (x: number, y: number) => {
  const ring = { id: ++ringIds, x, y };
  rings.value = [...rings.value, ring];
  setTimeout(() => (rings.value = rings.value.filter((r) => r !== ring)), RING_MS);
};

// BL_HP is the polymorphed form's while polymorphed, as Cocoa's u.mh
const cursorStroke = computed(() => cursorColor(Number(props.state.status.BL_HP?.text), Number(props.state.status.BL_HPMAX?.text)));

// a font the canvas asked for draws only once it has come
const fontsLoaded = ref(0);
const loaded = () => fontsLoaded.value++;
onMounted(() => document.fonts.addEventListener("loadingdone", loaded));
onBeforeUnmount(() => document.fonts.removeEventListener("loadingdone", loaded));

const drawCell = (ctx: CanvasRenderingContext2D, c: MapCell, left: number, top: number) => {
  const w = width.value;
  const h = height.value;
  const sym = symbols.value;
  const sheetTiles = tiles.value;
  if (sym) {
    drawSymbol(ctx, sym, c.symbol, c.color, left, top, c.customColor);
  } else if (sheetTiles) {
    drawTile(ctx, sheetTiles, c.bgTile, left, top, w, h);
    drawTile(ctx, sheetTiles, c.tile, left, top, w, h);
  }
  if (c.marks) drawMarks(ctx, c.marks, left, top, w, h, petMark.value);
};

const draw = () => {
  const ctx = canvas.value?.getContext("2d");
  if (!ctx) return;
  const w = width.value;
  const h = height.value;
  const { state, sheet } = props;
  ctx.imageSmoothingEnabled = w < sheet.width || h < sheet.height;
  ctx.fillStyle = MAP_BACKGROUND;
  ctx.fillRect(0, 0, COLNO * w, ROWNO * h);
  for (let y = 0; y < ROWNO; y++) {
    for (let x = 0; x < COLNO; x++) {
      const c = state.map[y * COLNO + x];
      if (!c) continue;
      // a creature moving is drawn over the map, so only its floor stays behind
      if ((moving.value.has(y * COLNO + x) || walked(x, y)) && tiles.value) drawTile(ctx, tiles.value, c.bgTile, x * w, y * h, w, h);
      else drawCell(ctx, c, x * w, y * h);
    }
  }
  if (state.cursor && !walked(state.cursor.x, state.cursor.y)) {
    ctx.strokeStyle = cursorStroke.value;
    ctx.lineWidth = 1;
    ctx.strokeRect(state.cursor.x * w + 0.5, state.cursor.y * h + 0.5, w - 1, h - 1);
  }
};
// whole, so the square beneath shows only as it fades
const drawDying = (el: unknown, d: Dying) => {
  const ctx = el instanceof HTMLCanvasElement ? el.getContext("2d") : null;
  if (!ctx) return;
  ctx.imageSmoothingEnabled = width.value < props.sheet.width || height.value < props.sheet.height;
  ctx.fillStyle = MAP_BACKGROUND;
  ctx.fillRect(0, 0, width.value, height.value);
  drawCell(ctx, d.cell, 0, 0);
};

const drawMoving = (el: unknown, m: Motion) => {
  const ctx = el instanceof HTMLCanvasElement ? el.getContext("2d") : null;
  if (!ctx || !tiles.value) return;
  ctx.imageSmoothingEnabled = width.value < props.sheet.width || height.value < props.sheet.height;
  ctx.clearRect(0, 0, width.value, height.value);
  drawTile(ctx, tiles.value, m.cell.tile, 0, 0, width.value, height.value);
  if (m.cell.marks) drawMarks(ctx, m.cell.marks, 0, 0, width.value, height.value, petMark.value);
};

// the cursor moves with the hero
const drawWalk = (el: unknown, s: Walking) => {
  const ctx = el instanceof HTMLCanvasElement ? el.getContext("2d") : null;
  if (!ctx || !tiles.value) return;
  const w = width.value;
  const h = height.value;
  ctx.imageSmoothingEnabled = w < props.sheet.width || h < props.sheet.height;
  ctx.clearRect(0, 0, w, h);
  drawTile(ctx, tiles.value, s.cell.tile, 0, 0, w, h);
  if (s.cell.marks) drawMarks(ctx, s.cell.marks, 0, 0, w, h, petMark.value);
  const { cursor } = props.state;
  const end = s.path.at(-1)!;
  if (cursor?.x === end.x && cursor.y === end.y) {
    ctx.strokeStyle = cursorStroke.value;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  }
};

// before paint: resizing the canvas has cleared it
onMounted(draw);
watch(
  [
    () => props.state.map,
    () => props.state.cursor,
    moving,
    walking,
    cursorStroke,
    () => props.sheet,
    tiles,
    () => props.cell,
    width,
    height,
    () => symbols.value?.font,
    () => symbols.value?.width,
    petMark,
    fontsLoaded,
  ],
  draw,
  { flush: "post" },
);

// the middle of the view in squares, kept as it scrolls: once the canvas has been resized, the browser
// has already clamped the scroll position to it
let shownSize = { width: width.value, height: height.value };
let middle: { x: number; y: number } | null = null;
const recordMiddle = () => {
  const el = scroller.value;
  if (el)
    middle = {
      x: (el.scrollLeft + el.clientWidth / 2) / shownSize.width,
      y: (el.scrollTop + el.clientHeight / 2) / shownSize.height,
    };
};

// a zoom keeps what was in the middle of the view there, then keeps the hero in view, as Cocoa's does
watch(
  [width, height],
  ([w, h]) => {
    const el = scroller.value;
    if (shownSize.width === w && shownSize.height === h) return;
    if (!middle) recordMiddle();
    shownSize = { width: w, height: h };
    if (!el || !middle) return;
    stopGlide();
    el.scrollLeft = middle.x * w - el.clientWidth / 2;
    el.scrollTop = middle.y * h - el.clientHeight / 2;
    const { cursor } = props.state;
    if (cursor) {
      if (props.centerHero) centerOn(el, cursor.x, cursor.y, w, h);
      else clipAround(el, cursor.x, cursor.y, w, h);
    }
    recordMiddle();
  },
  { flush: "post" },
);

// a trackpad pinch arrives as a wheel with ctrlKey in most browsers and as gesture events in Safari;
// either would otherwise zoom the page
let pinched = 0;
let idle = 0;
let gestureScale = 1;
const pinch = (by: number) => {
  pinched += by;
  clearTimeout(idle);
  idle = window.setTimeout(() => (pinched = 0), 200);
  if (Math.abs(pinched) < PINCH_STEP) return;
  props.onZoom(pinched > 0 ? 1 : -1);
  pinched = 0;
};
const onWheel = (e: WheelEvent) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  pinch(-e.deltaY);
};
const onGestureStart = (e: Event) => {
  e.preventDefault();
  gestureScale = 1;
};
const onGestureChange = (e: Event) => {
  e.preventDefault();
  const next = (e as Event & { scale: number }).scale;
  pinch((next - gestureScale) * 100);
  gestureScale = next;
};
onMounted(() => {
  const el = pane.value!;
  el.addEventListener("wheel", onWheel, { passive: false });
  el.addEventListener("gesturestart", onGestureStart);
  el.addEventListener("gesturechange", onGestureChange);
});
onBeforeUnmount(() => {
  const el = pane.value!;
  el.removeEventListener("wheel", onWheel);
  el.removeEventListener("gesturestart", onGestureStart);
  el.removeEventListener("gesturechange", onGestureChange);
  clearTimeout(idle);
});

// the view coasting to where it's going, quickly while far off and slowing as it comes, so steps one after another
// make one movement; it keeps its own position, as the browser may round the one it scrolls to
let glide: { left: number; top: number; x: number; y: number; at: number; frame: number } | null = null;
const stopGlide = () => {
  if (glide) cancelAnimationFrame(glide.frame);
  glide = null;
};
onBeforeUnmount(stopGlide);
const glideTo = (el: HTMLElement, left: number, top: number, glided: boolean) => {
  left = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, left));
  top = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, top));
  const was = { left: glide?.left ?? el.scrollLeft, top: glide?.top ?? el.scrollTop };
  if (left === was.left && top === was.top) return;
  if (!glided || stillMap()) {
    stopGlide();
    el.scrollLeft = left;
    el.scrollTop = top;
    return;
  }
  if (glide) {
    glide.left = left;
    glide.top = top;
    return;
  }
  const tick = (now: number) => {
    if (!glide) return;
    const k = coast((now - glide.at) / 1000);
    glide.at = now;
    glide.x += (glide.left - glide.x) * k;
    glide.y += (glide.top - glide.y) * k;
    const done = Math.abs(glide.left - glide.x) < 0.5 && Math.abs(glide.top - glide.y) < 0.5;
    el.scrollLeft = done ? glide.left : glide.x;
    el.scrollTop = done ? glide.top : glide.y;
    if (done) glide = null;
    else glide.frame = requestAnimationFrame(tick);
  };
  glide = { left, top, x: el.scrollLeft, y: el.scrollTop, at: performance.now(), frame: requestAnimationFrame(tick) };
};
// a hand on the map takes over from a glide
const takeOver = (e: Event) => {
  if (!(e instanceof WheelEvent && e.ctrlKey)) stopGlide();
};

// follow the hero, centering it whenever the map overflows and the setting asks for it, from where a glide is going;
// only a move of the cursor glides, however far, as on a teleport, but not onto another level
let followed: string | null = null;
const follow = (glided: boolean) => {
  const el = scroller.value;
  const { cursor, status } = props.state;
  if (!el || !cursor) return;
  const level = [status.dungeon_name?.text, status.dungeon_level?.text, status.BL_LEVELDESC?.text].join("|");
  if (level !== followed) glided = false;
  followed = level;
  const view = {
    scrollLeft: glide?.left ?? el.scrollLeft,
    scrollTop: glide?.top ?? el.scrollTop,
    clientWidth: el.clientWidth,
    clientHeight: el.clientHeight,
    scrollWidth: el.scrollWidth,
    scrollHeight: el.scrollHeight,
  };
  if (props.centerHero) centerOn(view, cursor.x, cursor.y, shownSize.width, shownSize.height);
  else clipAround(view, cursor.x, cursor.y, shownSize.width, shownSize.height);
  glideTo(el, view.scrollLeft, view.scrollTop, glided);
};
// after the next paint, once the panels above have taken their size, and once for changes that come together
let following = 0;
let jumps = false;
const followSoon = (glided: boolean) => {
  jumps ||= !glided;
  if (following) return;
  following = requestAnimationFrame(() =>
    setTimeout(() => {
      following = 0;
      follow(!jumps);
      jumps = false;
    }),
  );
};
onMounted(() => followSoon(false));
watch(() => props.state.cursor, () => followSoon(true));
watch(() => props.centerHero, () => followSoon(false));
onBeforeUnmount(() => cancelAnimationFrame(following));

const square = (e: MouseEvent) => {
  const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
  const x = Math.floor((e.clientX - rect.left) / width.value);
  const y = Math.floor((e.clientY - rect.top) / height.value);
  return x >= 1 && x < COLNO && y >= 0 && y < ROWNO ? { x, y } : null;
};

const click = (e: MouseEvent) => {
  e.preventDefault();
  cancelTooltip();
  const at = square(e);
  if (at) props.onClick(at.x, at.y, CLICK_PRIMARY);
};

const openMenu = (e: MouseEvent) => {
  e.preventDefault();
  cancelTooltip();
  const at = square(e);
  if (!at) return;
  const opened = { ...at, left: e.clientX, top: e.clientY, term: null };
  menu.value = opened;
  void props.describe(at.x, at.y).then((text) => {
    const term = text ? wikiTerm(text) : "";
    if (term && menu.value === opened) menu.value = { ...opened, term };
  });
};

// flip the menu above or left of the pointer where it would run off the window, as a native menu does
watch(
  menu,
  (m) => {
    const el = menuEl.value;
    if (!m || !el) return;
    const { width, height } = el.getBoundingClientRect();
    const left = m.left + width > window.innerWidth ? m.left - width : m.left;
    const top = m.top + height > window.innerHeight ? m.top - height : m.top;
    el.style.left = `${Math.max(0, left)}px`;
    el.style.top = `${Math.max(0, top)}px`;
  },
  { flush: "post" },
);

const closeMenu = () => (menu.value = null);
// any other key closes the menu and still plays
const onMenuKey = (e: KeyboardEvent) => {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
  }
  closeMenu();
};
watch(menu, (m, before) => {
  if (!m === !before) return;
  if (m) {
    window.addEventListener("keydown", onMenuKey, true);
    window.addEventListener("blur", closeMenu);
  } else {
    window.removeEventListener("keydown", onMenuKey, true);
    window.removeEventListener("blur", closeMenu);
  }
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onMenuKey, true);
  window.removeEventListener("blur", closeMenu);
});

const move = (e: MouseEvent) => {
  const at = square(e);
  if (at && hover?.x === at.x && hover.y === at.y) return;
  cancelTooltip();
  if (!at) return;
  showTip(
    async () => {
      const text = await props.describe(at.x, at.y);
      return text && tooltipText(text);
    },
    e.clientX + 12,
    e.clientY + 16,
  );
  hover = at;
};
const scrolled = () => {
  cancelTooltip();
  menu.value = null;
  recordMiddle();
  measureView();
};

// what's in view, in squares, for the minimap
const measureView = () => {
  const el = scroller.value;
  if (!el || !props.onView) return;
  props.onView({
    x: el.scrollLeft / width.value,
    y: el.scrollTop / height.value,
    width: Math.min(COLNO, el.clientWidth / width.value),
    height: Math.min(ROWNO, el.clientHeight / height.value),
    // scroll sizes are rounded, which can leave a map that fits a pixel over
    overflows: el.scrollWidth - el.clientWidth > 1 || el.scrollHeight - el.clientHeight > 1,
  });
};
let resizes: ResizeObserver | null = null;
onMounted(() => {
  resizes = new ResizeObserver(() => {
    // whole pixels down, as a map a fraction wider than its pane would scroll
    const box = scroller.value!.getBoundingClientRect();
    paneSize.value = { width: Math.floor(box.width), height: Math.floor(box.height) };
    measureView();
  });
  resizes.observe(scroller.value!);
});
onBeforeUnmount(() => resizes?.disconnect());
watch([width, height], measureView, { flush: "post" });
/** Brings the square to the middle of the view, as far as the map's edges allow. */
const goTo = (x: number, y: number) => {
  const el = scroller.value;
  if (!el) return;
  stopGlide();
  el.scrollLeft = x * width.value - el.clientWidth / 2;
  el.scrollTop = y * height.value - el.clientHeight / 2;
};
defineExpose({ goTo, showBanner, showRing });
const lookHere = (m: ContextMenu) => {
  menu.value = null;
  props.onClick(m.x, m.y, CLICK_SECONDARY);
};
const searchWiki = (term: string) => {
  menu.value = null;
  window.open(wikiUrl(term), "_blank", "noopener");
};
</script>

<template>
  <div ref="pane" class="map-pane">
    <div ref="scroller" class="map" @scroll="scrolled" @wheel.passive="takeOver" @pointerdown="takeOver" @touchstart.passive="takeOver">
      <div class="map-surface">
        <canvas
          ref="canvas"
          :data-cursor="state.cursor ? `${state.cursor.x},${state.cursor.y}` : undefined"
          :width="COLNO * width"
          :height="ROWNO * height"
          @click="click"
          @contextmenu="openMenu"
          @mousemove="move"
          @mouseleave="cancelTooltip"
        />
        <canvas
          v-for="d in dying"
          :key="d.id"
          :ref="(el) => drawDying(el, d)"
          class="dying"
          :width="width"
          :height="height"
          :style="{ left: `${d.x * width}px`, top: `${d.y * height}px` }"
        />
        <canvas
          v-for="m in moving.values()"
          :key="m.id"
          :ref="(el) => drawMoving(el, m)"
          class="motion"
          :class="m.kind"
          :width="width"
          :height="height"
          :style="{ left: `${m.x * width}px`, top: `${m.y * height}px`, '--dx': m.dx, '--dy': m.dy, '--reach': m.hit ? 0.28 : 0.2 }"
        />
        <canvas
          v-for="w in walking.values()"
          :key="`walk${w.id}`"
          :ref="(el) => drawWalk(el, w)"
          class="walk"
          :width="width"
          :height="height"
          :style="walkStyle(w)"
        />
        <div
          v-for="r in rings"
          :key="`ring${r.id}`"
          class="hero-ring"
          :style="{ left: `${(r.x + 0.5) * width}px`, top: `${(r.y + 0.5) * height}px`, width: `${width}px`, height: `${width}px` }"
        />
        <span
          v-for="f in floaters"
          :key="f.id"
          class="floater"
          :class="[f.kind, f.severity]"
          :style="{ left: `${(f.x + 0.5 + f.shift) * width}px`, top: `${(f.y - f.stack * 0.45) * height}px`, fontSize: `${sizeOf(f)}px` }"
          >{{ f.text }}</span
        >
      </div>
    </div>
    <button v-if="onShowInventory" class="show-inventory" @click="onShowInventory">Show Inventory</button>
    <div v-if="banner" :key="banner.id" class="level-banner" aria-hidden="true">
      <div class="level-banner-title">{{ banner.title }}</div>
      <div v-if="banner.subtitle" class="level-banner-subtitle">{{ banner.subtitle }}</div>
    </div>
    <slot name="toolbar" />
    <div class="map-zoom">
      <slot name="controls" />
      <button class="fit-toggle" aria-label="Zoom to fit" title="Zoom to fit" :aria-pressed="fit" @click="onSetFit?.(!fit)">
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1.5 5.5v-4h4M10.5 1.5h4v4M14.5 10.5v4h-4M5.5 14.5h-4v-4" /></svg>
      </button>
      <button aria-label="Zoom out" @click="onZoom(-1)">−</button>
      <button aria-label="Zoom in" @click="onZoom(1)">+</button>
    </div>
    <div v-if="menu" class="context-backdrop" @mousedown="menu = null" @contextmenu.prevent>
      <div ref="menuEl" class="context-menu" role="menu" @mousedown.stop>
        <button role="menuitem" @click="lookHere(menu)">Look here</button>
        <button v-if="menu.term" role="menuitem" @click="searchWiki(menu.term)">Search the NetHack Wiki for ‘{{ menu.term }}’</button>
      </div>
    </div>
    <div v-if="tip" class="tooltip" role="tooltip" :style="{ left: `${tip.left}px`, top: `${tip.top}px` }">{{ tip.text }}</div>
  </div>
</template>

<style scoped>
.map-pane { position: relative; flex: 1; min-height: 0; display: flex; }
.map-zoom { position: absolute; right: 12px; bottom: 12px; display: flex; gap: 4px; }
.map-zoom button { width: 28px; padding: 2px 0; opacity: 0.8; }
.map-zoom .fit-toggle { display: inline-flex; align-items: center; justify-content: center; }
.map-zoom .fit-toggle[aria-pressed="true"] { background: var(--action); border-color: var(--action); color: var(--on-action); }
/* over the menu bar, so a click there closes this menu first */
.context-backdrop { position: fixed; inset: 0; z-index: 12; }
.context-menu {
  position: fixed; display: flex; flex-direction: column; padding: 4px; min-width: 160px;
  background: var(--panel); border: 1px solid var(--border); border-radius: 6px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.5);
}
.context-menu button { text-align: left; background: none; border: none; padding: 4px 10px; border-radius: 4px; }
.context-menu button:hover { background: var(--border); }
.show-inventory { position: absolute; top: 8px; right: 20px; font-size: 11px; padding: 2px 8px; opacity: 0.8; }
/* gold, as Animated's, from the square's middle out to well past it */
.hero-ring {
  position: absolute; pointer-events: none; border: 3px solid #ffe14a; border-radius: 50%;
  box-shadow: 0 0 6px #ffe14a; animation: hero-ring 0.6s ease-out forwards;
}
@keyframes hero-ring {
  from { transform: translate(-50%, -50%) scale(0.3); opacity: 1; }
  to { transform: translate(-50%, -50%) scale(2.6); opacity: 0; }
}
/* over the map's upper middle, fading in and out; the status panel says the same for screen readers */
.level-banner {
  position: absolute; left: 0; right: 0; top: 22%; text-align: center; pointer-events: none;
  text-shadow: 0 0 3px #000, 0 0 3px #000, 0 2px 8px #000;
  animation: level-banner 2.2s ease-in-out forwards;
}
.level-banner-title { color: var(--bright); font-size: 28px; font-weight: 700; }
.level-banner-subtitle { color: var(--text); font-size: 16px; margin-top: 4px; }
@keyframes level-banner {
  from { opacity: 0; transform: translateY(6px); }
  15% { opacity: 1; transform: none; }
  75% { opacity: 1; }
  to { opacity: 0; }
}
/* a floater by the right edge mustn't widen what scrolls */
.map-surface { position: relative; width: max-content; overflow-x: clip; }
.floater {
  position: absolute; pointer-events: none; white-space: nowrap; font-weight: 700; line-height: 1;
  color: var(--text); text-shadow: 0 0 2px #000, 0 0 2px #000, 0 1px 3px #000;
  animation: floater-rise 0.9s ease-out forwards;
}
/* a flash, then a fade to what's left on the square */
.dying { position: absolute; pointer-events: none; animation: dying 0.6s ease-in forwards; }
@keyframes dying {
  from { filter: brightness(1); opacity: 1; }
  12% { filter: brightness(2.2); opacity: 1; }
  30% { filter: brightness(1); opacity: 1; }
  to { filter: brightness(1); opacity: 0; }
}
/* out to the target quickly, back more softly */
.motion { position: absolute; pointer-events: none; }
.motion.lunge { animation: lunge 150ms forwards; }
@keyframes lunge {
  from { transform: none; animation-timing-function: ease-out; }
  40% { transform: translate(calc(var(--dx) * var(--reach) * 100%), calc(var(--dy) * var(--reach) * 100%)); animation-timing-function: ease-in-out; }
  to { transform: none; }
}
.walk { position: absolute; left: 0; top: 0; pointer-events: none; }
/* a jitter that dies away, pushed back from the blow */
.motion.shake { animation: shake 220ms linear forwards; }
@keyframes shake {
  0% { transform: translate(calc(0.0% + var(--dx) * 11.0%), calc(var(--dy) * 11.0%)); }
  5% { transform: translate(calc(6.9% + var(--dx) * 9.9%), calc(var(--dy) * 9.9%)); }
  10% { transform: translate(calc(7.7% + var(--dx) * 8.9%), calc(var(--dy) * 8.9%)); }
  15% { transform: translate(calc(2.4% + var(--dx) * 7.9%), calc(var(--dy) * 7.9%)); }
  20% { transform: translate(calc(-4.2% + var(--dx) * 7.0%), calc(var(--dy) * 7.0%)); }
  25% { transform: translate(calc(-6.8% + var(--dx) * 6.2%), calc(var(--dy) * 6.2%)); }
  30% { transform: translate(calc(-3.7% + var(--dx) * 5.4%), calc(var(--dy) * 5.4%)); }
  35% { transform: translate(calc(1.8% + var(--dx) * 4.6%), calc(var(--dy) * 4.6%)); }
  40% { transform: translate(calc(5.1% + var(--dx) * 4.0%), calc(var(--dy) * 4.0%)); }
  45% { transform: translate(calc(4.0% + var(--dx) * 3.3%), calc(var(--dy) * 3.3%)); }
  50% { transform: translate(calc(0.0% + var(--dx) * 2.8%), calc(var(--dy) * 2.8%)); }
  55% { transform: translate(calc(-3.3% + var(--dx) * 2.2%), calc(var(--dy) * 2.2%)); }
  60% { transform: translate(calc(-3.4% + var(--dx) * 1.8%), calc(var(--dy) * 1.8%)); }
  65% { transform: translate(calc(-1.0% + var(--dx) * 1.3%), calc(var(--dy) * 1.3%)); }
  70% { transform: translate(calc(1.6% + var(--dx) * 1.0%), calc(var(--dy) * 1.0%)); }
  75% { transform: translate(calc(2.2% + var(--dx) * 0.7%), calc(var(--dy) * 0.7%)); }
  80% { transform: translate(calc(1.1% + var(--dx) * 0.4%), calc(var(--dy) * 0.4%)); }
  85% { transform: translate(calc(-0.4% + var(--dx) * 0.2%), calc(var(--dy) * 0.2%)); }
  90% { transform: translate(calc(-0.9% + var(--dx) * 0.1%), calc(var(--dy) * 0.1%)); }
  95% { transform: translate(calc(-0.4% + var(--dx) * 0.0%), calc(var(--dy) * 0.0%)); }
  100% { transform: translate(calc(0.0% + var(--dx) * 0.0%), calc(var(--dy) * 0.0%)); }
}
/* the meters' warning amber, as the hero's HP drops */
.floater.taken { color: #d29922; }
.floater.miss { color: var(--muted); font-weight: 400; }
/* a status in its badge's colour, one ended quieter, and experience green as a stat gone up */
.floater.status.caution { color: #f5c518; }
.floater.status.warning { color: #ea580c; }
.floater.status.danger { color: var(--danger); }
.floater.ended { color: var(--muted); font-weight: 400; }
.floater.xp { color: var(--hp); }
/* from just above the square, centred over it */
@keyframes floater-rise {
  from { transform: translate(-50%, -100%); opacity: 1; }
  70% { opacity: 1; }
  to { transform: translate(-50%, -250%); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .hero-ring { display: none; }
  .level-banner { animation-name: level-banner-fade; }
  @keyframes level-banner-fade {
    from { opacity: 0; }
    15% { opacity: 1; }
    75% { opacity: 1; }
    to { opacity: 0; }
  }
  .motion.lunge, .motion.shake { animation: none; }
  .dying { animation-name: dying-fade; }
  @keyframes dying-fade {
    from { opacity: 1; }
    to { opacity: 0; }
  }
  .floater { animation-name: floater-fade; }
  @keyframes floater-fade {
    from { transform: translate(-50%, -100%); opacity: 1; }
    70% { opacity: 1; }
    to { transform: translate(-50%, -100%); opacity: 0; }
  }
}
</style>
