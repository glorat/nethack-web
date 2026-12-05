<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { cursorColor } from "../port/cursor";
import { tooltipText, wikiTerm, wikiUrl } from "../port/describe";
import { useTooltip } from "./tooltip";
import { COLNO, ROWNO, type GameState } from "../port/state";
import { FLOATER_MS, type Floater } from "../port/floaters";
import { type Dying, DYING_MS } from "../port/dying";
import { LUNGE_MS, type Motion, SHAKE_MS } from "../port/motion";
import { drawTile, sheetForCell, type TileSheet } from "../tiles";
import { asciiCell, type AsciiFont, MAP_BACKGROUND } from "./ascii";
import { type CellLook, drawCell } from "./cell";
import CellSprite from "./CellSprite.vue";
import { levelBanner } from "../port/status-header";
import { centerOn, clipAround } from "./scroll";
import petMarkUrl from "./petmark.png";
import type { Viewport } from "../port/minimap";
import { coast } from "../port/slide";
import type { HeroAura } from "../port/aura";
import { WALK_EASING, walkFrames, type Walk } from "../port/walk";
import { type Shown, useShown } from "./shown";

const props = defineProps<{
  state: GameState;
  /** Hits, misses and the hero's damage rising from their squares. */
  floaters: Shown<Floater>[];
  /** What shows on the hero while a status lasts, and where the hero stands; drawn only with tiles. */
  aura: (HeroAura & { x: number; y: number }) | null;
  /** Monsters just killed, fading from their squares. */
  dying: Shown<Dying>[];
  /** Creatures walking from square to square, while they do. */
  walks: Shown<Walk>[];
  /** Creatures lunging at what they attack or shaking as they're hurt; drawn only with tiles, as NetHack Modern does. */
  motions: Shown<Motion>[];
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
  const bySquare = new Map<number, Shown<Motion>>();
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
  const bySquare = new Map<number, Shown<Walk>>();
  if (!tiles.value || symbols.value || stillMap()) return bySquare;
  for (const w of props.walks) {
    const end = w.path.at(-1)!;
    const at = end.y * COLNO + end.x;
    if (!moving.value.has(at) && props.state.map[at]?.glyph === w.cell.glyph) bySquare.set(at, w);
  }
  return bySquare;
});
const walked = (x: number, y: number) => walking.value.has(y * COLNO + x);
// the cursor moves with the hero
const walkCursor = (w: Walk) => {
  const { cursor } = props.state;
  const end = w.path.at(-1)!;
  return cursor?.x === end.x && cursor.y === end.y ? cursorStroke.value : null;
};

// a few words over the map for a moment, a newer one taking an older one's place
const BANNER_MS = 2200;
const banners = useShown<{ title: string; subtitle: string }>();
const banner = computed(() => banners.shown.value[0] ?? null);
const showBanner = (title: string, subtitle: string) => {
  banners.clear();
  banners.show([{ title, subtitle }], BANNER_MS);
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

// a ring spreading out from a square, as on gaining a level
const RING_MS = 600;
const rings = useShown<{ x: number; y: number }>();
const showRing = (x: number, y: number) => rings.show([{ x, y }], RING_MS);

// each effect's length, for its animation below
const ms = (n: number) => `${n}ms`;
const lengths = { floater: ms(FLOATER_MS), dying: ms(DYING_MS), lunge: ms(LUNGE_MS), shake: ms(SHAKE_MS), ring: ms(RING_MS), banner: ms(BANNER_MS) };
// on the hero's square, sliding along the hero's walk as the hero's picture does
const auraStyle = computed(() => {
  const aura = props.aura;
  if (!aura || !tiles.value || symbols.value) return null;
  return { transform: `translate(${aura.x * width.value}px, ${aura.y * height.value}px)`, width: `${width.value}px`, height: `${height.value}px`, "--h": `${height.value}px` };
});
// the hero's own picture, for the colour to blend with, as the aura's moving with the hero keeps it from the map below
const auraPicture = computed(() => {
  const aura = props.aura;
  if (!aura?.tint && !aura?.air) return null;
  const cell = props.state.map[aura.y * COLNO + aura.x];
  return cell?.creature ? cell : null;
});
// the picture's outline, so the colour falls on the hero and not the floor around it
const auraMask = computed(() => {
  const cell = auraPicture.value;
  const canvas = document.createElement("canvas");
  const ctx = cell && canvas.getContext("2d");
  if (!ctx) return null;
  canvas.width = look.value.width;
  canvas.height = look.value.height;
  ctx.imageSmoothingEnabled = look.value.smooth;
  drawCell(ctx, look.value, cell, 0, 0, false);
  return { maskImage: `url(${canvas.toDataURL()})` };
});
// hidden rather than taken away while the hero lunges or shakes off its square, so stone doesn't start again from the feet
const auraAway = computed(() => !!props.aura && moving.value.has(props.aura.y * COLNO + props.aura.x));
// the map's cursor, drawn again over the picture that covers it
const auraCursor = computed(() => {
  const { aura, state } = props;
  return auraPicture.value && aura && state.cursor?.x === aura.x && state.cursor.y === aura.y ? cursorStroke.value : null;
});
// the hero lunging or shaking, coloured as its picture is
const motionTint = (m: Motion) => (props.aura?.tint && m.x === props.aura.x && m.y === props.aura.y ? props.aura.tint : null);
const auraEl = ref<HTMLElement | null>(null);
const heroWalk = computed(() => [...walking.value.values()].find((w) => w.mon === 0) ?? null);
watch([heroWalk, auraEl], ([walk, el]) => {
  if (!el) return;
  for (const a of el.getAnimations()) a.cancel();
  if (!walk) return;
  const slide = el.animate(walkFrames(walk.path), { duration: walk.ms, easing: WALK_EASING, fill: "both" });
  slide.startTime = walk.at;
});
// an Archimedean spiral, two turns out from the middle, in a 20-unit box
const SWIRL = Array.from({ length: 49 }, (_, i) => {
  const a = (i / 48) * 4 * Math.PI;
  const r = (i / 48) * 9;
  return `${i ? "L" : "M"}${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
}).join("");

// BL_HP is the polymorphed form's while polymorphed, as Cocoa's u.mh
const cursorStroke = computed(() => cursorColor(Number(props.state.status.BL_HP?.text), Number(props.state.status.BL_HPMAX?.text)));

// a font the canvas asked for draws only once it has come
const fontsLoaded = ref(0);
const loaded = () => fontsLoaded.value++;
onMounted(() => document.fonts.addEventListener("loadingdone", loaded));
onBeforeUnmount(() => document.fonts.removeEventListener("loadingdone", loaded));

const look = computed<CellLook>(() => ({
  symbols: symbols.value,
  tiles: tiles.value,
  width: width.value,
  height: height.value,
  smooth: width.value < props.sheet.width || height.value < props.sheet.height,
  petMark: petMark.value,
}));

const draw = () => {
  const ctx = canvas.value?.getContext("2d");
  if (!ctx) return;
  const w = width.value;
  const h = height.value;
  const { state } = props;
  ctx.imageSmoothingEnabled = look.value.smooth;
  ctx.fillStyle = MAP_BACKGROUND;
  ctx.fillRect(0, 0, COLNO * w, ROWNO * h);
  for (let y = 0; y < ROWNO; y++) {
    for (let x = 0; x < COLNO; x++) {
      const c = state.map[y * COLNO + x];
      if (!c) continue;
      // a creature moving is drawn over the map, so only its floor stays behind
      if ((moving.value.has(y * COLNO + x) || walked(x, y)) && tiles.value) drawTile(ctx, tiles.value, c.bgTile, x * w, y * h, w, h);
      else drawCell(ctx, look.value, c, x * w, y * h);
    }
  }
  if (state.cursor && !walked(state.cursor.x, state.cursor.y)) {
    ctx.strokeStyle = cursorStroke.value;
    ctx.lineWidth = 1;
    ctx.strokeRect(state.cursor.x * w + 0.5, state.cursor.y * h + 0.5, w - 1, h - 1);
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
    look,
    () => props.cell,
    () => symbols.value?.font,
    () => symbols.value?.width,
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
        <CellSprite v-for="d in dying" :key="d.id" :cell="d.cell" :look="look" whole class="dying" :style="{ left: `${d.x * width}px`, top: `${d.y * height}px` }" />
        <CellSprite
          v-for="m in moving.values()"
          :key="m.id"
          :cell="m.cell"
          :look="look"
          class="motion"
          :class="[m.kind, motionTint(m)]"
          :style="{ left: `${m.x * width}px`, top: `${m.y * height}px`, '--dx': m.dx, '--dy': m.dy, '--reach': m.hit ? 0.28 : 0.2 }"
        />
        <CellSprite v-for="w in walking.values()" :key="`walk${w.id}`" :cell="w.cell" :look="look" :cursor="walkCursor(w)" :walk="w" class="walk" />
        <div
          v-for="r in rings.shown.value"
          :key="`ring${r.id}`"
          class="hero-ring"
          :style="{ left: `${(r.x + 0.5) * width}px`, top: `${(r.y + 0.5) * height}px`, width: `${width}px`, height: `${width}px` }"
        />
        <div v-if="aura && auraStyle" ref="auraEl" class="aura" :style="auraStyle" aria-hidden="true">
          <div v-if="auraPicture" class="aura-hero" :class="{ away: auraAway }">
            <div v-if="aura.tint === 'stoning'" class="aura-stone">
              <CellSprite :cell="auraPicture" :look="look" />
              <div class="aura-sheen" :style="auraMask" />
            </div>
            <template v-else>
              <CellSprite :cell="auraPicture" :look="look" />
              <div class="aura-tint" :class="aura.tint ?? 'air'" :style="auraMask" />
            </template>
          </div>
          <div v-if="aura.tint && aura.tint !== 'stoning'" class="aura-halo" :class="aura.tint" />
          <template v-if="aura.air">
            <div class="aura-shadow" />
            <div class="aura-underglow" />
          </template>
          <div v-if="auraCursor" class="aura-cursor" :style="{ '--cursor': auraCursor }" />
          <div v-if="aura.glow" class="aura-glow" />
          <div v-if="aura.head === 'stunned'" class="aura-stars">
            <span v-for="i in 3" :key="i" class="aura-star" :style="{ '--i': i - 1 }">✦</span>
          </div>
          <svg v-else-if="aura.head === 'confused'" class="aura-swirl" viewBox="-10 -10 20 20"><path :d="SWIRL" /></svg>
          <div v-else-if="aura.head === 'asleep'" class="aura-sleep">
            <span v-for="i in 3" :key="i" class="aura-z" :style="{ '--i': i - 1 }">z</span>
          </div>
        </div>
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
  box-shadow: 0 0 6px #ffe14a; animation: hero-ring v-bind("lengths.ring") ease-out forwards;
}
@keyframes hero-ring {
  from { transform: translate(-50%, -50%) scale(0.3); opacity: 1; }
  to { transform: translate(-50%, -50%) scale(2.6); opacity: 0; }
}
/* over the map's upper middle, fading in and out; the status panel says the same for screen readers */
.level-banner {
  position: absolute; left: 0; right: 0; top: 22%; text-align: center; pointer-events: none;
  text-shadow: 0 0 3px #000, 0 0 3px #000, 0 2px 8px #000;
  animation: level-banner v-bind("lengths.banner") ease-in-out forwards;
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
  animation: floater-rise v-bind("lengths.floater") ease-out forwards;
}
/* a flash, then a fade to what's left on the square */
.dying { position: absolute; pointer-events: none; animation: dying v-bind("lengths.dying") ease-in forwards; }
@keyframes dying {
  from { filter: brightness(1); opacity: 1; }
  12% { filter: brightness(2.2); opacity: 1; }
  30% { filter: brightness(1); opacity: 1; }
  to { filter: brightness(1); opacity: 0; }
}
/* out to the target quickly, back more softly */
.motion { position: absolute; pointer-events: none; }
.motion.lunge { animation: lunge v-bind("lengths.lunge") forwards; }
@keyframes lunge {
  from { transform: none; animation-timing-function: ease-out; }
  40% { transform: translate(calc(var(--dx) * var(--reach) * 100%), calc(var(--dy) * var(--reach) * 100%)); animation-timing-function: ease-in-out; }
  to { transform: none; }
}
.walk { position: absolute; left: 0; top: 0; pointer-events: none; }
/* a jitter that dies away, pushed back from the blow */
.motion.shake { animation: shake v-bind("lengths.shake") linear forwards; }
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
/* a status on the hero while it lasts, over its square and moving with it, as NetHack Modern draws them */
.aura { position: absolute; left: 0; top: 0; pointer-events: none; }
.aura-stars { position: absolute; left: 0; top: -22%; width: 100%; height: 44%; }
.aura-star {
  position: absolute; left: 0; top: 0; font-size: calc(var(--h) * 0.26); line-height: 1; color: #ffd84a;
  text-shadow: 0 0 2px #000, 0 0 3px #000; offset-path: ellipse(40% 32% at 50% 50%); offset-rotate: 0deg;
  animation: aura-orbit 1.6s linear infinite; animation-delay: calc(var(--i) * -0.5333s);
}
@keyframes aura-orbit {
  from { offset-distance: 0%; }
  to { offset-distance: 100%; }
}
.aura-swirl {
  position: absolute; left: 30%; top: -24%; width: 40%; height: 40%; fill: none; stroke: #c49bff; stroke-width: 2.2; stroke-linecap: round;
  filter: drop-shadow(0 0 1px #000); animation: aura-spin 2.4s linear infinite;
}
@keyframes aura-spin {
  to { transform: rotate(-360deg); }
}
.aura-sleep { position: absolute; left: 55%; top: -10%; width: 40%; height: 40%; }
.aura-z {
  position: absolute; left: 0; bottom: 0; font: 700 calc(var(--h) * 0.28) / 1 var(--font); color: #cfe3ff;
  text-shadow: 0 0 2px #000, 0 0 3px #000; opacity: 0; animation: aura-z 2.4s ease-out infinite; animation-delay: calc(var(--i) * -0.8s);
}
@keyframes aura-z {
  from { transform: translate(0, 0) scale(0.6); opacity: 0; }
  15% { opacity: 1; }
  to { transform: translate(60%, -140%) scale(1.25); opacity: 0; }
}
.aura-glow {
  position: absolute; left: 0; top: 30%; width: 100%; height: 70%; border-radius: 50%;
  background: radial-gradient(closest-side, rgba(255, 80, 50, 0.6), rgba(255, 80, 50, 0)); mix-blend-mode: screen;
  animation: aura-glow 1.6s ease-in-out infinite alternate;
}
@keyframes aura-glow {
  from { opacity: 0.45; }
  to { opacity: 1; }
}
/* the hero's colour while a status lasts: a soft patch on the figure, as the tiles carry their floor, and a halo */
.aura-hero, .aura-hero canvas, .aura-tint, .aura-sheen { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
.aura-hero.away { visibility: hidden; }
.aura-tint, .aura-sheen { mask-size: 100% 100%; }
.aura-halo { position: absolute; inset: -18%; border-radius: 50%; mix-blend-mode: screen; animation: aura-breathe 1.6s ease-in-out infinite alternate; }
.aura-tint.slimed { background: #5fe03a; mix-blend-mode: color; animation: aura-tint 1.6s ease-in-out infinite alternate; }
.aura-halo.slimed { background: radial-gradient(closest-side, rgba(90, 220, 50, 0) 55%, rgba(90, 220, 50, 0.55) 75%, rgba(90, 220, 50, 0)); }
.aura-tint.sick { background: #c9cf3a; mix-blend-mode: color; animation: aura-tint 2.4s ease-in-out infinite alternate; }
.aura-halo.sick { background: radial-gradient(closest-side, rgba(170, 180, 40, 0) 50%, rgba(170, 180, 40, 0.45) 75%, rgba(170, 180, 40, 0)); animation-duration: 2.4s; }
.aura-tint.paralyzed { background: #8cc8ff; mix-blend-mode: color; opacity: 0.75; }
.aura-halo.paralyzed { background: radial-gradient(closest-side, rgba(180, 225, 255, 0) 55%, rgba(200, 235, 255, 0.6) 72%, rgba(180, 225, 255, 0)); animation: aura-tint 2s ease-in-out infinite alternate; }
.aura-tint.air { background: #bfe4ff; mix-blend-mode: soft-light; opacity: 0.7; }
@keyframes aura-tint {
  from { opacity: 0.45; }
  to { opacity: 0.8; }
}
@keyframes aura-breathe {
  from { opacity: 0.45; transform: scaleX(0.85); }
  to { opacity: 1; transform: scaleX(1.05); }
}
/* levitating or flying: a shadow on the floor below the feet, and a pale glow */
.aura-shadow { position: absolute; left: 22%; bottom: -6%; width: 56%; height: 14%; border-radius: 50%; background: radial-gradient(closest-side, rgba(0, 0, 0, 0.75), rgba(0, 0, 0, 0)); }
.aura-underglow {
  position: absolute; left: 0; bottom: -14%; width: 100%; height: 34%; border-radius: 50%;
  background: radial-gradient(closest-side, rgba(170, 220, 255, 0.75), rgba(170, 220, 255, 0)); mix-blend-mode: screen; animation: aura-breathe 1.8s ease-in-out infinite alternate;
}
/* turning to stone from the feet up, with a sheen across the stone */
.aura-stone { position: absolute; left: 0; top: 0; width: 100%; height: 100%; filter: grayscale(1) contrast(0.9) brightness(1.15); animation: aura-stoning 3s ease-in-out both; }
@keyframes aura-stoning {
  from { clip-path: inset(85% 0 0 0); }
  to { clip-path: inset(10% 0 0 0); }
}
.aura-sheen {
  background: linear-gradient(115deg, transparent 35%, rgba(255, 255, 255, 0.35) 50%, transparent 65%) no-repeat; background-size: 250% 100%;
  mix-blend-mode: overlay; animation: aura-sheen 2.6s ease-in-out infinite;
}
@keyframes aura-sheen {
  from { background-position: 120% 0; }
  to { background-position: -20% 0; }
}
.motion.stoning { filter: grayscale(0.6); }
.motion.slimed { filter: sepia(1) saturate(3) hue-rotate(55deg); }
.motion.sick { filter: sepia(1) saturate(2.5) hue-rotate(15deg); }
.motion.paralyzed { filter: grayscale(0.4) sepia(1) saturate(2) hue-rotate(170deg); }
/* as the map draws it: one pixel inside the square's edge */
.aura-cursor { position: absolute; left: 0; top: 0; width: 100%; height: 100%; box-shadow: inset 0 0 0 1px var(--cursor); }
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
  /* still: the stars set round the head, one z, a steady glow */
  .aura-star { animation: none; offset-distance: calc(var(--i) * 33.3%); }
  .aura-swirl, .aura-glow { animation: none; }
  .aura-z { animation: none; }
  .aura-z:first-child { opacity: 1; }
  /* still: the stone most of the way up, steady colours */
  .aura-stone { animation: none; clip-path: inset(25% 0 0 0); }
  .aura-sheen, .aura-tint, .aura-halo, .aura-underglow { animation: none; }
  .aura-tint.slimed, .aura-tint.sick { opacity: 0.65; }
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
