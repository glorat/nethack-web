import { expect, test } from "vitest";
import { ArrowChords, commandInputKey, directionKey, keyCode, takeLine, type KeyLike } from "../../src/port/keys";

const k = (key: string, mods: Partial<{ ctrlKey: boolean; altKey: boolean; metaKey: boolean }> = {}) =>
  keyCode({ key, ctrlKey: false, altKey: false, metaKey: false, ...mods });

test("printable keys pass through", () => {
  expect(k("a")).toBe(97);
  expect(k("Z")).toBe(90);
  expect(k(".")).toBe(46);
});

test("arrows and navigation keys become vi-keys", () => {
  expect(k("ArrowLeft")).toBe("h".charCodeAt(0));
  expect(k("PageDown")).toBe("n".charCodeAt(0));
});

test("control and meta combinations", () => {
  expect(k("d", { ctrlKey: true })).toBe(4);
  expect(k("x", { altKey: true })).toBe(0x80 | 120);
  expect(k("c", { metaKey: true })).toBeNull();
});

const PRINTABLE = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
const LETTERS = PRINTABLE.filter((c) => /[a-z]/i.test(c));
const MODIFIERS = [false, true].flatMap((ctrlKey) =>
  [false, true].flatMap((altKey) => [false, true].flatMap((altGraph) => [false, true].map((shiftKey) => ({ ctrlKey, altKey, altGraph, shiftKey })))),
);

test("no key with any modifiers is 0, which the core would take for a click", () => {
  for (const c of PRINTABLE) for (const mods of MODIFIERS) expect(keyCode(event(c, mods))).not.toBe(0);
});

test("AltGr types its character, whether or not the browser also reports Ctrl and Alt, as Windows does", () => {
  for (const c of PRINTABLE) {
    expect(keyCode(event(c, { altGraph: true }))).toBe(c.charCodeAt(0));
    expect(keyCode(event(c, { altGraph: true, ctrlKey: true, altKey: true }))).toBe(c.charCodeAt(0));
  }
});

test("Ctrl gives the control code, Alt or not, and no key where there's none", () => {
  for (const c of LETTERS) {
    const control = c.toUpperCase().charCodeAt(0) & 0x1f;
    expect(keyCode(event(c, { ctrlKey: true }))).toBe(control);
    expect(keyCode(event(c, { ctrlKey: true, altKey: true }))).toBe(control);
  }
  for (const c of PRINTABLE.filter((c) => !/[a-z[\\\]^_]/i.test(c))) expect(keyCode(event(c, { ctrlKey: true }))).toBeNull();
});

test("special keys and ignored keys", () => {
  expect(k("Enter")).toBe(13);
  expect(k("Escape")).toBe(27);
  expect(k("Shift")).toBeNull();
  expect(k("F5")).toBeNull();
});

test("keys typed ahead into a line prompt make its text", () => {
  const press = (...keys: string[]) => keys.map((key) => ({ key, ctrlKey: false, altKey: false, metaKey: false }));
  expect(takeLine(press("p", "r", "a", "y", "Enter", "l"))).toEqual({ text: "pray", end: "return" });
  expect(takeLine(press("p", "x", "Backspace", "r"))).toEqual({ text: "pr", end: null });
  expect(takeLine(press("a", "Escape"))).toEqual({ text: "a", end: "escape" });

  const rest = press("y", "Enter", "j");
  takeLine(rest);
  expect(rest).toEqual(press("j"));
});

const event = (key: string, mods: Partial<KeyLike> = {}): KeyLike => ({ key, ctrlKey: false, altKey: false, metaKey: false, ...mods });

test("characters typed ahead with AltGr are text, and Ctrl without it isn't", () => {
  for (const c of PRINTABLE) {
    expect(takeLine([event(c, { altGraph: true, ctrlKey: true, altKey: true }), event("Enter")]).text).toBe(c);
    expect(takeLine([event(c, { ctrlKey: true }), event("Enter")]).text).toBe("");
  }
});

const typed = (keys: KeyLike[]) => keys.map((e) => String.fromCharCode(keyCode(e)!)).join("");

test("two arrows pressed together move diagonally", () => {
  const chords = new ArrowChords();
  expect(chords.down(event("ArrowLeft"))).toEqual([]);
  expect(typed(chords.down(event("ArrowUp")))).toBe("y");
  expect(chords.up()).toEqual([]);
  expect(chords.up()).toEqual([]);
  chords.down(event("ArrowDown"));
  expect(typed(chords.down(event("ArrowRight")))).toBe("n");
});

test("two keypad arrows pressed together, with Num Lock off, move diagonally", () => {
  const chords = new ArrowChords();
  chords.down(event("ArrowUp", { code: "Numpad8" }));
  const [both] = chords.down(event("ArrowRight", { code: "Numpad6" }));
  expect(String.fromCharCode(directionKey(both!, "47896321><")!)).toBe("9");
});

test("an arrow alone moves when released", () => {
  const chords = new ArrowChords();
  expect(chords.down(event("ArrowRight"))).toEqual([]);
  expect(typed(chords.up())).toBe("l");
});

test("a held arrow repeats, and other keys are typed at once, after any held arrow", () => {
  const chords = new ArrowChords();
  chords.down(event("ArrowUp"));
  expect(typed(chords.down(event("ArrowUp")))).toBe("kk");
  expect(chords.up()).toEqual([]);
  expect(typed(chords.down(event("s")))).toBe("s");
  chords.down(event("ArrowLeft"));
  expect(typed(chords.down(event("ArrowRight")))).toBe("hl");
  chords.down(event("ArrowLeft"));
  expect(typed(chords.down(event("s")))).toBe("hs");
});

test("an arrow with a modifier is neither held nor part of a diagonal", () => {
  const chords = new ArrowChords();
  expect(chords.down(event("ArrowLeft", { ctrlKey: true }))).toHaveLength(1);
  chords.down(event("ArrowLeft"));
  expect(chords.down(event("ArrowUp", { altKey: true })).map((e) => e.key)).toEqual(["ArrowLeft", "ArrowUp"]);
});

test("at a direction prompt the arrows give the core's own direction keys", () => {
  expect(String.fromCharCode(directionKey(event("ArrowLeft"), "hykulnjb><")!)).toBe("h");
  expect(String.fromCharCode(directionKey(event("PageDown"), "hykulnjb><")!)).toBe("n");
  // number_pad
  expect(String.fromCharCode(directionKey(event("ArrowUp"), "47896321><")!)).toBe("8");
  expect(String.fromCharCode(directionKey(event("End"), "47896321><")!)).toBe("1");
  expect(String.fromCharCode(directionKey(event("."), "47896321><")!)).toBe(".");
});

test("at a direction prompt the keypad and modified arrows point the same way", () => {
  expect(String.fromCharCode(directionKey(event("8", { code: "Numpad8" }), "hykulnjb><")!)).toBe("k");
  expect(String.fromCharCode(directionKey(event("Home", { code: "Numpad7" }), "hykulnjb><")!)).toBe("y");
  expect(String.fromCharCode(directionKey(event("5", { code: "Numpad5" }), "hykulnjb><")!)).toBe(".");
  expect(directionKey(event("Enter", { code: "NumpadEnter" }), "hykulnjb><")).toBe(13);
  expect(String.fromCharCode(directionKey(event("ArrowLeft", { ctrlKey: true }), "47896321><")!)).toBe("4");
  // the digit row is a digit
  expect(String.fromCharCode(directionKey(event("8", { code: "Digit8" }), "hykulnjb><")!)).toBe("8");
  expect(directionKey(event("ArrowLeft", { metaKey: true }), "hykulnjb><")).toBeNull();
});

test("as a command keypad 5 is the core's 5 with number_pad on, and rests with it off", () => {
  expect(String.fromCharCode(commandInputKey(event("5", { code: "Numpad5" }), "47896321><")!)).toBe("5");
  expect(String.fromCharCode(commandInputKey(event("Clear", { code: "Numpad5" }), "47896321><")!)).toBe("5");
  expect(String.fromCharCode(commandInputKey(event("5", { code: "Numpad5" }), "hykulnjb><")!)).toBe(".");
  expect(String.fromCharCode(commandInputKey(event("8", { code: "Numpad8" }), "47896321><")!)).toBe("8");
});

test("as a command Shift with an arrow or the keypad runs, in the core's run key for number_pad", () => {
  const shift = { shiftKey: true };
  const run = (e: KeyLike, directions: string) => commandInputKey(e, directions);
  expect(run(event("ArrowLeft", shift), "hykulnjb><")).toBe("H".charCodeAt(0));
  expect(run(event("4", { ...shift, code: "Numpad4" }), "hykulnjb><")).toBe("H".charCodeAt(0));
  expect(run(event("Home", { ...shift, code: "Numpad7" }), "hzkulnjb><")).toBe("Z".charCodeAt(0));
  expect(run(event("ArrowLeft", shift), "47896321><")).toBe(0x80 | "4".charCodeAt(0));
  expect(run(event("9", { ...shift, code: "Numpad9" }), "41236987><")).toBe(0x80 | "3".charCodeAt(0));
  // other modifiers and other keys are as before
  expect(run(event("ArrowLeft", { ctrlKey: true, shiftKey: true }), "hykulnjb><")).toBe("h".charCodeAt(0));
  expect(run(event("H", shift), "hykulnjb><")).toBe("H".charCodeAt(0));
  expect(run(event("$", { ...shift, code: "Digit4" }), "47896321><")).toBe("$".charCodeAt(0));
  // a direction prompt takes no run
  expect(directionKey(event("ArrowLeft", shift), "hykulnjb><")).toBe("h".charCodeAt(0));
});

test("two shifted arrows run diagonally, and an arrow shifted alone stays apart", () => {
  const chords = new ArrowChords();
  chords.down(event("ArrowLeft", { shiftKey: true }));
  const [both] = chords.down(event("ArrowUp", { shiftKey: true }));
  expect(commandInputKey(both, "hykulnjb><")).toBe("Y".charCodeAt(0));
  chords.down(event("ArrowLeft", { shiftKey: true }));
  expect(chords.down(event("ArrowUp")).map((e) => e.key)).toEqual(["ArrowLeft", "ArrowUp"]);
});

test("macOS's Option keys give meta commands from the key pressed, not the character Option makes", () => {
  const option = (key: string, code: string, shiftKey = false) => keyCode({ key, code, shiftKey, ctrlKey: false, altKey: true, metaKey: false });
  expect(option("¬", "KeyL")).toBe(0x80 | "l".charCodeAt(0));
  expect(option("π", "KeyP")).toBe(0x80 | "p".charCodeAt(0));
  // Option-E starts an accent
  expect(option("Dead", "KeyE")).toBe(0x80 | "e".charCodeAt(0));
  expect(option("Ç", "KeyC", true)).toBe(0x80 | "C".charCodeAt(0));
  expect(option("™", "Digit2")).toBe(0x80 | "2".charCodeAt(0));
  // where Alt makes no character of its own, as on Windows and Linux, the key is read as before
  expect(option("l", "KeyL")).toBe(0x80 | "l".charCodeAt(0));
  expect(option("Alt", "AltLeft")).toBeNull();
});

test("where Option composes, the layout's own character for the key gives the meta command, on any layout", () => {
  const option = (key: string, code: string, base: string, shiftKey = false) =>
    keyCode({ key, code, base, shiftKey, ctrlKey: false, altKey: true, metaKey: false });
  // German: Option-L is @
  expect(option("@", "KeyL", "l")).toBe(0x80 | "l".charCodeAt(0));
  // Dvorak: L is where QWERTY has P
  expect(option("¬", "KeyP", "l")).toBe(0x80 | "l".charCodeAt(0));
  expect(option("Ç", "KeyC", "c", true)).toBe(0x80 | "C".charCodeAt(0));
  expect(option("÷", "Slash", "/")).toBe(0x80 | "/".charCodeAt(0));
  // the shifted character of a key that isn't a letter isn't known
  expect(option("¿", "Slash", "/", true)).toBeNull();
});
