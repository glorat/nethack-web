import { expect, test } from "vitest";
import { keyCode } from "../../src/port/keys";
import { keyLike } from "../../src/ui/keyevent";

const PRINTABLE = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));

/** A key event as a browser gives it, holding AltGraph or not. */
const event = (key: string, code: string, mods: { ctrlKey?: boolean; altKey?: boolean; altGraph: boolean }) =>
  ({ key, code, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...mods, getModifierState: (m: string) => m === "AltGraph" && mods.altGraph }) as unknown as KeyboardEvent;

test("a key event's AltGraph state is read, off macOS", () => {
  expect(keyLike(event("@", "KeyQ", { ctrlKey: true, altKey: true, altGraph: true }), false).altGraph).toBe(true);
  expect(keyLike(event("@", "KeyQ", { ctrlKey: true, altKey: true, altGraph: false }), false).altGraph).toBe(false);
});

test("on macOS, an Option key reported with AltGraph, as Firefox does, types as it does without", () => {
  // KeyQ has a character of its own to fall back on, and Quote none
  for (const c of PRINTABLE)
    for (const code of ["KeyQ", "Quote"])
      for (const ctrlKey of [false, true]) {
        const typed = (altGraph: boolean) => keyCode(keyLike(event(c, code, { ctrlKey, altKey: true, altGraph }), true));
        expect(typed(true)).toBe(typed(false));
      }
});
