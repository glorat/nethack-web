import { nextTick, onBeforeUnmount, type Ref, watch } from "vue";
import { biggerTextSize, DEFAULT_TEXT_SIZE, smallerTextSize } from "../../port/textsize";
import type { useViewSettings } from "./view-settings";

// with Cmd or Ctrl, as Cocoa's View menu has them; 0 is back to the starting size
const ZOOM_KEYS: Record<string, -1 | 0 | 1> = { "=": 1, "+": 1, "-": -1, "0": 0 };
// with Cmd or Ctrl and Option, as Cocoa's View menu has them; 0 is back to the default
const TEXT_SIZE_KEYS: Record<string, (size: number) => number> = {
  Equal: biggerTextSize,
  Minus: smallerTextSize,
  Digit0: () => DEFAULT_TEXT_SIZE,
};

/**
 * Zoom keys, text size keys, Cmd-period and Ctrl-Cmd-S, which work with a dialog open too, as Cocoa's menu shortcuts do:
 * listening from when the game plays, after the menu bar it brings and before any dialog, as the browser would zoom the page otherwise.
 */
export function useShortcuts(playing: Ref<boolean>, view: ReturnType<typeof useViewSettings>) {
  const onShortcut = (e: KeyboardEvent) => {
    // not AltGr, which Ctrl+Alt is on Windows and Linux, typing } \\ @ and the like
    const textStep = (e.metaKey || e.ctrlKey) && e.altKey && !e.getModifierState("AltGraph") ? TEXT_SIZE_KEYS[e.code] : undefined;
    if (textStep) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return view.setTextSize(textStep(view.textSize.value), true);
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
      return view.setShowInventory(!view.showInventory.value);
    }
    const step = (e.metaKey || e.ctrlKey) && !e.altKey ? ZOOM_KEYS[e.key] : undefined;
    if (step === undefined) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    view.zoom(step);
  };
  watch(playing, (on) => {
    if (!on) return window.removeEventListener("keydown", onShortcut, true);
    // once the menu bar it brings is listening
    void nextTick(() => window.addEventListener("keydown", onShortcut, true));
  });
  onBeforeUnmount(() => window.removeEventListener("keydown", onShortcut, true));
}
