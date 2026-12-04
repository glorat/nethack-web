<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, onUpdated, reactive, ref, watch } from "vue";
import type { MenuHow, MenuItem, MenuSelection } from "../../protocol";
import { positionalLetters } from "../../port/letters";
import { scrollPoints, type MenuPoint } from "../../port/pages";
import { isHeading, isQuestion, splitFields } from "../../port/question";
import { sortedOrder } from "../../port/sort";
import { listsStack } from "../../port/stack";
import { tileBox, tileStyle, type TileSheet } from "../../tiles";
import { textStyle } from "../colors";
import { headingStyle } from "../menu-style";

const props = defineProps<{
  how: MenuHow;
  prompt: string;
  items: MenuItem[];
  /** Letters the menu takes as answers too, though it doesn't list them. */
  unlisted?: string;
  sheet: TileSheet;
}>();
const emit = defineEmits<{ done: [selection: MenuSelection[] | null] }>();

const ICON = 24;
const CHECK = 14;
const LETTER = 12;
const GAP = 6;
const ATR_BOLD = 1;
const ATR_INVERSE = 7;
const MAX_COUNT = 0x7fffffff;
const SCROLL_KEYS = { ArrowUp: 1, ArrowDown: 1, PageUp: 1, PageDown: 1, Home: 1, End: 1 };
const PAGE_KEYS = { "<": "prev", ">": "next", "^": "first", "|": "last" } as const;
// how long after a scroll a zero-movement mousemove is still Safari's synthetic one
const SCROLL_HUSH = 250;

const how = props.how;
const items = computed(() => props.items);
// what is picked, each with how many of it: -1 for all
const selected = reactive(new Map(props.items.flatMap((item, i) => (item.preselected && item.identifier !== 0 ? [[i, -1] as [number, number]] : []))));
// digits typed before an item's letter: take only that many of it
const count = ref(0);
const sorted = ref(false);
const order = computed(() => (sorted.value ? sortedOrder(items.value) : items.value.map((_, i) => i)));
// a menu too long for the core to letter gets a fixed letter by position, shown or not
const positional = computed(() => how !== "none" && order.value.filter((i) => items.value[i].identifier !== 0).length > 52);
const labels = computed(() => positionalLetters(items.value, order.value, how));
const label = (i: number) => labels.value.get(i) ?? "";
// only lists of things are worth sorting
const sortable = computed(() => how !== "none" && items.value.some((item) => item.tile >= 0));
const question = computed(() => isQuestion(how, items.value));

const finish = (picked: Map<number, number>) =>
  emit(
    "done",
    [...picked].map(([i, n]) => ({ identifier: items.value[i].identifier, count: n })),
  );

const taking = () => {
  const n = count.value;
  count.value = 0;
  return n > 0 ? n : -1;
};

const toggle = (indices: number[]) => {
  const n = taking();
  for (const i of indices) {
    if (selected.has(i)) selected.delete(i);
    else selected.set(i, n);
  }
};

// a count typed first is for one item, so this drops it, as tty does
const setAll = (on: boolean) => {
  count.value = 0;
  items.value.forEach((item, i) => {
    if (item.identifier === 0) return;
    if (!on) selected.delete(i);
    else if (!selected.has(i)) selected.set(i, -1);
  });
};

const choose = (i: number) => {
  if (items.value[i].identifier === 0) return;
  if (how === "one") return finish(new Map([[i, taking()]]));
  if (how === "any") toggle([i]);
};

// a read-only list is read like a text view: selected, copied and scrolled by key
const list = ref<HTMLDivElement | null>(null);
let pages: MenuPoint[] = [];
let scrolledAt = 0;
let pointerAt: { x: number; y: number } | null = null;
let pointerBefore: { x: number; y: number } | null = null;
const markScroll = () => {
  scrolledAt = performance.now();
};
const pageAt = (el: HTMLElement) => {
  let at = 0;
  for (let i = 0; i < pages.length; i++) if (pages[i].top <= el.scrollTop + 1) at = i;
  return at;
};
const snapPage = (where: "prev" | "next" | "first" | "last") => {
  const el = list.value;
  if (!el || !pages.length) return;
  const at = where === "first" ? 0 : where === "last" ? pages.length - 1 : Math.max(0, Math.min(pages.length - 1, pageAt(el) + (where === "next" ? 1 : -1)));
  // whole pixels, rounded down, so sub-pixel layout cannot tuck the first row under the heading
  el.scrollTop = Math.floor(pages[at].top);
  markScroll();
};
const selectList = () => {
  if (!list.value) return;
  const range = document.createRange();
  range.selectNodeContents(list.value);
  getSelection()?.removeAllRanges();
  getSelection()?.addRange(range);
};
const scrollList = (key: string) => {
  const el = list.value;
  if (!el) return;
  const page = el.clientHeight * 0.9;
  const by: Record<string, number> = { ArrowUp: -20, ArrowDown: 20, PageUp: -page, PageDown: page, Home: -el.scrollHeight, End: el.scrollHeight };
  el.scrollTop += by[key];
  markScroll();
};
// copied as Cocoa's text view holds it: a letter, a tab and the item, columns tab-separated
const copyList = (e: ClipboardEvent) => {
  const selection = getSelection();
  if (!selection || !list.value || !e.clipboardData) return;
  const lines = [...list.value.children].flatMap((row, n) => {
    if (!selection.containsNode(row, true)) return [];
    const item = items.value[order.value[n]];
    return [item.identifier === 0 ? item.text : `${label(order.value[n])}\t${item.text}`];
  });
  if (!lines.length) return;
  e.preventDefault();
  e.clipboardData.setData("text/plain", lines.join("\n"));
};

// the row the arrow keys, a click or in a pick-one menu the mouse are on, for Return or space;
// a question's answers are buttons, so it has none
const highlight = ref<number | null>(null);
const highlights = computed(() => how !== "none" && !question.value);
const reveal = (i: number) => list.value?.children[order.value.indexOf(i)]?.scrollIntoView({ block: "nearest" });
const moveHighlight = (step: 1 | -1) => {
  const rows = order.value.filter((i) => items.value[i].identifier !== 0);
  if (!rows.length) return;
  const at = highlight.value === null ? -1 : rows.indexOf(highlight.value);
  const next = at < 0 ? (step > 0 ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, at + step));
  highlight.value = rows[next];
  reveal(rows[next]);
};

// sorting moves the highlighted row
watch(
  sorted,
  () => {
    if (highlight.value !== null) reveal(highlight.value);
  },
  { flush: "post" },
);

// Track the pointer over the whole list, including headings and padding, so a scroll under a
// still pointer is not mistaken for a move onto a row.
const track = (e: MouseEvent) => {
  pointerBefore = pointerAt;
  pointerAt = { x: e.clientX, y: e.clientY };
};
const hovered = (e: MouseEvent, i: number) => {
  if (how !== "one") return;
  // WebKit sends a mousemove with no movement just after scrolling when the row
  // moves under a still pointer; that is not the player pointing at a new row.
  const samePlace = pointerBefore?.x === e.clientX && pointerBefore?.y === e.clientY;
  const first = pointerBefore === null;
  if (!e.movementX && !e.movementY && (samePlace || (first && performance.now() - scrolledAt < SCROLL_HUSH))) return;
  highlight.value = i;
};

// Measure each row's content once per layout; the page keys then only move by whole pages.
let measured: ResizeObserver | undefined;
const measurePages = () => {
  measured?.disconnect();
  const el = list.value;
  if (!el) return;
  const measure = () => {
    const box = el.getBoundingClientRect();
    const rows = [...el.children].map((child, n) => {
      const rect = child.getBoundingClientRect();
      const style = getComputedStyle(child);
      const top = rect.top - box.top + el.scrollTop;
      return {
        height: rect.height,
        selectable: items.value[order.value[n]]?.identifier !== 0,
        heading: child.classList.contains("menu-heading"),
        contentTop: top + (parseFloat(style.paddingTop) || 0),
        contentBottom: top + rect.height - (parseFloat(style.paddingBottom) || 0),
      };
    });
    // A page that would leave less than a viewport below is pulled to the end instead: the last
    // item ends at the bottom, rather than leaving blank space under a short final page.
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    pages = scrollPoints(rows, el.clientHeight, how !== "none")
      .map((point) => ({ ...point, top: Math.min(point.top, max) }))
      .filter((point, i, all) => i === 0 || point.top > all[i - 1].top);
  };
  measure();
  measured = new ResizeObserver(measure);
  measured.observe(el);
};
watch([items, sorted], measurePages, { flush: "post" });

// the headings' class symbols share one column, past the widest heading as the font draws it, which a width in ch can't know
let aligned: ResizeObserver | undefined;
const alignHeadings = () => {
  aligned?.disconnect();
  const texts = [...(list.value?.querySelectorAll<HTMLElement>(".menu-heading-text") ?? [])];
  if (!texts.length) return;
  const range = document.createRange();
  const align = () => {
    const widest = Math.max(
      ...texts.map((t) => {
        range.selectNodeContents(t);
        return range.getBoundingClientRect().width;
      }),
    );
    for (const t of texts) t.style.minWidth = `${Math.ceil(widest)}px`;
  };
  align();
  aligned = new ResizeObserver(align);
  for (const t of texts) aligned.observe(t);
};
onUpdated(alignHeadings);

const onKey = (e: KeyboardEvent) => {
  e.stopPropagation();
  if (how === "none" && (e.metaKey || e.ctrlKey) && e.key === "c") return;
  e.preventDefault();
  if (how === "none" && (e.metaKey || e.ctrlKey) && e.key === "a") return selectList();
  if (e.key in PAGE_KEYS) return snapPage(PAGE_KEYS[e.key as keyof typeof PAGE_KEYS]);
  if (how === "none" && e.key in SCROLL_KEYS) return scrollList(e.key);
  if (e.key === "Escape") return emit("done", null);
  // not keys typed before the menu opened, replayed into it: they can't have meant a row they hadn't seen
  if (highlights.value && e.isTrusted && (e.key === "ArrowDown" || e.key === "ArrowUp")) return moveHighlight(e.key === "ArrowDown" ? 1 : -1);
  const lit = highlight.value;
  if (how === "one" && (e.key === "Enter" || e.key === " ") && lit !== null) return choose(lit);
  if (how === "any" && e.key === " " && lit !== null) return toggle([lit]);
  if (e.key === "Enter" || (e.key === " " && how !== "one")) {
    if (how === "one" && selected.size === 0) return emit("done", null);
    return finish(selected);
  }
  if (how === "none") return;
  const letters = items.value.flatMap((item, i) => (item.identifier !== 0 && label(i) === e.key ? [i] : []));
  const group = items.value.flatMap((item, i) => (item.identifier !== 0 && item.groupAccelerator === e.key ? [i] : []));
  if (positional.value && letters.length > 1 && list.value) {
    // the same letter repeats every 52 rows; take the copy the player can actually see
    const box = list.value.getBoundingClientRect();
    const sticky = [...list.value.querySelectorAll<HTMLElement>(".menu-heading")].filter((heading) => heading.getBoundingClientRect().top <= box.top + 1).at(-1);
    const covered = sticky ? sticky.getBoundingClientRect().bottom : box.top;
    const shown = letters.find((i) => {
      const rect = list.value?.children[order.value.indexOf(i)]?.getBoundingClientRect();
      return rect && rect.bottom > covered && rect.top < box.bottom;
    });
    if (!shown) return;
    letters.splice(0, letters.length, shown);
  }
  // a digit is a group's symbol, such as 0 for iron balls, only before a count is started, as in tty
  const digit = e.key >= "0" && e.key <= "9" && !(count.value === 0 && group.length);
  if (!letters.length && digit) {
    const next = count.value * 10 + Number(e.key);
    // the core takes a count as a 32-bit int, and splitting a stack by a wrapped one panics
    if (next <= MAX_COUNT) count.value = next;
    return;
  }
  const hits = letters.length ? letters : group;
  // an item's identifier in these menus is its letter
  if (!hits.length && how === "one" && e.key.length === 1 && (props.unlisted ?? "").includes(e.key)) return emit("done", [{ identifier: e.key.charCodeAt(0), count: taking() }]);
  if (!hits.length && how === "any" && (e.key === "." || e.key === ",")) return setAll(true);
  if (!hits.length && how === "any" && (e.key === "-" || e.key === "\\")) return setAll(false);
  if (!hits.length) return;
  if (how === "one") return choose(hits[0]);
  toggle(hits);
  reveal(hits[0]);
};
// before the dialog is painted, or a fast key press is lost
onMounted(() => {
  if (how === "one") list.value?.addEventListener("mousemove", track, true);
  measurePages();
  alignHeadings();
  window.addEventListener("keydown", onKey, true);
});
onBeforeUnmount(() => {
  list.value?.removeEventListener("mousemove", track, true);
  measured?.disconnect();
  aligned?.disconnect();
  window.removeEventListener("keydown", onKey, true);
});

// the core separates columns with tabs or runs of spaces; a grid lines up every row's,
// and a row of columns that isn't an item starts where the items' text does
const split = (item: MenuItem) => splitFields(item.text.trim());
// menu_objsyms puts the class glyph on inventory headings as a "  ('x')" suffix. That is
// decoration on the heading, not a menu column: treating it as one drops the uppercase
// and indents the whole heading through the tabbed grid.
const headingSymbol = (item: MenuItem, i: number) => {
  if (item.identifier !== 0 || !isHeading(item, items.value[i + 1])) return null;
  const fields = split(item);
  return fields.length === 2 && /^\('\S'\)$/.test(fields[1]) ? fields[1] : null;
};
const columns = computed(() => Math.max(...items.value.map((item, i) => split(item).length - (headingSymbol(item, i) ? 1 : 0))));
// a tile or letter column only if some item has one
const icon = computed(() => tileBox(props.sheet, ICON, ICON));
const hasTiles = computed(() => items.value.some((item) => item.identifier !== 0 && item.tile >= 0));
const hasLetters = computed(() => items.value.some((item, i) => item.identifier !== 0 && label(i) !== ""));
const lead = computed(() => [how === "any" && CHECK, hasTiles.value && icon.value.width, hasLetters.value && LETTER].filter((w): w is number => !!w));
// auto, as a subgrid row's padding goes into its edge tracks
const grid = computed(() => ({ gridTemplateColumns: `repeat(${lead.value.length + columns.value}, auto) 1fr` }));
// as in tty, text indented four spaces lines up with the items' text after "a - "
const indented = (item: MenuItem) => {
  const spaces = item.text.length - item.text.trimStart().length;
  return spaces >= 4 && lead.value.length > 0 && items.value.some((other) => other.identifier !== 0);
};
const itemStart = computed(() => `${lead.value.reduce((sum, w) => sum + w + GAP, 0)}px`);
// inside the text, so a column menu's grid keeps its columns
const taken = (i: number) => {
  const n = selected.get(i) ?? -1;
  return n > 0 ? n : null;
};

/** How to draw a heading or a line of text. */
const line = (item: MenuItem, i: number) => {
  const heading = isHeading(item, items.value[i + 1]);
  const strong = heading && (item.attr === ATR_INVERSE || item.attr === ATR_BOLD);
  const kind = heading ? `menu-heading${strong ? " strong" : ""}` : "menu-line";
  const style = heading ? headingStyle(item) : textStyle(item.color, item.attr);
  const symbol = headingSymbol(item, i);
  if (symbol) return { shape: "symbol" as const, kind, style, symbol };
  if (columns.value > 1 && split(item).length > 1) return { shape: "columns" as const, kind, style };
  if (!heading && indented(item)) return { shape: "indented" as const, kind, style: { ...style, paddingLeft: `calc(14px + ${itemStart.value})` } };
  return { shape: "plain" as const, kind, style };
};
const rows = computed(() => order.value.map((i) => ({ item: items.value[i], i, line: items.value[i].identifier === 0 ? line(items.value[i], i) : null })));
const listClass = computed(() => `menu-items${columns.value > 1 ? " tabbed" : ""}${how === "none" ? " readonly" : ""}${how === "any" ? " pick-any" : ""}`);
const clicked = (i: number) => {
  if (how === "none") return;
  highlight.value = i;
  choose(i);
};
</script>

<template>
  <div v-if="question" class="dialog-backdrop">
    <div class="dialog menu-dialog question" role="dialog">
      <div v-if="prompt" class="dialog-title">{{ prompt }}</div>
      <div class="answers">
        <template v-for="(item, i) in items" :key="i">
          <template v-if="item.identifier === 0"
            ><p v-if="item.text.trim()" class="hint">{{ item.text.trim() }}</p></template
          >
          <button v-else :class="`answer${item.preselected ? ' primary' : ''}`" @click="choose(i)">
            <span class="inv-letter">{{ item.accelerator }}</span><span :style="textStyle(item.color, item.attr)">{{ item.text }}</span>
          </button>
        </template>
      </div>
      <div class="dialog-buttons">
        <span v-if="count > 0" class="hint">Count: {{ count }}</span>
        <button @click="emit('done', null)">Cancel</button>
      </div>
    </div>
  </div>
  <div v-else class="dialog-backdrop">
    <div class="dialog menu-dialog" role="dialog">
      <div v-if="prompt" class="dialog-title">{{ prompt }}</div>
      <div
        ref="list"
        :class="listClass"
        :style="columns > 1 ? grid : undefined"
        @copy="how === 'none' && copyList($event)"
        @scroll="markScroll"
        @wheel="markScroll"
        @mouseleave="how === 'one' && (highlight = null)"
      >
        <template v-for="{ item, i, line: l } in rows" :key="i">
          <template v-if="l">
            <div v-if="l.shape === 'symbol'" :class="`${l.kind} with-symbol`" :style="l.style">
              <span class="menu-heading-text">{{ split(item)[0] }}</span><span class="menu-heading-sym">{{ l.symbol }}</span>
            </div>
            <div v-else-if="l.shape === 'columns'" :class="`${l.kind} columns`" :style="{ '--menu-lead': lead.length + 1 }">
              <span v-for="(f, n) in split(item)" :key="n" class="menu-field" :style="l.style">{{ f }}</span>
            </div>
            <div v-else-if="l.shape === 'indented'" :class="l.kind" :style="l.style">{{ item.text.slice(4) || " " }}</div>
            <div v-else :class="l.kind" :style="l.style">{{ item.text || " " }}</div>
          </template>
          <!-- a list to read is text to select and copy, not buttons -->
          <component
            :is="how === 'none' ? 'div' : 'button'"
            v-else
            :class="`menu-item${selected.has(i) ? ' selected' : ''}${highlight === i ? ' highlighted' : ''}`"
            :role="how === 'any' ? 'menuitemcheckbox' : undefined"
            :aria-checked="how === 'any' ? selected.has(i) : undefined"
            @click="clicked(i)"
            @mousemove="hovered($event, i)"
            ><span v-if="how === 'any'" class="menu-check" /><span
              v-if="hasTiles"
              class="inv-icon"
              :style="{ width: `${icon.width}px`, height: `${icon.height}px`, ...tileStyle(sheet, item.tile, icon.width, icon.height) }"
            /><span v-if="hasLetters" class="inv-letter">{{ label(i) }}</span
            ><template v-if="columns > 1"
              ><span v-for="(f, n) in split(item)" :key="n" class="menu-field" :style="textStyle(item.color, item.attr)"
                ><span v-if="n === 0 && taken(i)" class="menu-count">{{ taken(i) }} of </span>{{ f }}</span
              ></template
            ><span v-else class="menu-text" :style="textStyle(item.color, item.attr)"
              ><span v-if="taken(i)" class="menu-count">{{ taken(i) }} of </span>{{ item.text }}</span
            ></component
          >
        </template>
      </div>
      <div class="dialog-buttons">
        <div class="dialog-left">
          <button v-if="how === 'any'" @click="setAll(true)">Select All</button>
          <label v-if="sortable" class="sort-toggle"><input v-model="sorted" type="checkbox" />Sort A–Z</label>
        </div>
        <span v-if="count > 0" class="hint">Count: {{ count }}</span>
        <span v-else-if="listsStack(how, items)" class="hint">Type a number, then a letter, for only that many.</span>
        <button v-if="how === 'none'" class="primary" @click="emit('done', null)">Close</button>
        <button v-else @click="emit('done', null)">Cancel</button>
        <button v-if="how === 'any'" class="primary" @click="finish(selected)">OK</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sort-toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--muted);
}
.menu-heading {
  font-size: calc(11px * var(--text-scale));
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
  padding: 8px 14px 2px;
}
.menu-heading.strong {
  color: var(--text);
}
.menu-heading.with-symbol {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.menu-heading-text {
  display: inline-block;
  flex: none;
}
.menu-heading-sym {
  flex: none;
  white-space: pre;
}
.menu-items .menu-heading {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--panel);
}
/* a row scrolled into view from below stops under the pinned heading, not behind it */
.menu-items {
  scroll-padding-top: calc(16px * var(--text-scale) + 10px);
}
.menu-line {
  white-space: pre-wrap;
  padding: 1px 14px;
}
.menu-items.tabbed > .menu-line:not(.columns),
.menu-items.tabbed > .menu-heading:not(.columns) {
  display: block;
}
.menu-items.tabbed > .menu-heading.with-symbol {
  display: flex;
}
.menu-item {
  padding: 3px 14px;
}
.menu-item.selected {
  background: var(--selected);
}
.menu-items.pick-any .menu-item.selected {
  background: none;
}
.menu-items.pick-any .menu-item.selected:hover {
  background: var(--hover);
}
.menu-check {
  width: 14px;
  height: 14px;
  flex: none;
  box-sizing: border-box;
  border: 1px solid var(--muted);
  border-radius: 3px;
  display: grid;
  place-items: center;
}
.menu-item.selected .menu-check {
  background: var(--accent);
  border-color: var(--accent);
}
.menu-item.selected .menu-check::after {
  content: "✓";
  color: var(--on-accent);
  font-size: 11px;
  line-height: 1;
}
.menu-item.highlighted {
  outline: 1px solid var(--accent);
  outline-offset: -1px;
}
.menu-items.readonly {
  user-select: text;
}
.menu-items.readonly .menu-item {
  cursor: text;
}
.menu-items.readonly .menu-item:hover {
  background: none;
}
.menu-text {
  white-space: pre;
}
.menu-dialog {
  max-width: 90vw;
}
.menu-dialog.question {
  width: calc(380px * var(--text-scale));
}
.menu-dialog .answers .hint {
  font-size: calc(12px * var(--text-scale));
}
.menu-dialog .answer {
  font-size: calc(14px * var(--text-scale));
}
.menu-count {
  color: var(--accent);
  font-weight: 600;
}
.menu-items.tabbed {
  display: grid;
  column-gap: 6px;
}
.menu-items.tabbed > * {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: subgrid;
}
.menu-heading.columns {
  text-transform: none;
  letter-spacing: normal;
}
.menu-items.tabbed > .columns > :first-child {
  grid-column: var(--menu-lead);
}
.menu-field {
  white-space: pre;
  padding-right: 10px;
}
@media (pointer: coarse) {
  .menu-items.tabbed > .menu-item {
    align-items: center;
  }
}
</style>
