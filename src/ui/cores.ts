// This page's cores: which are kept for offline play, and the downloads that keep them, the same in either mode.
import { onBeforeUnmount, reactive, ref, shallowRef } from "vue";
import { CoreDownloads, type CoreState } from "../port/core-download";
import { coreFiles } from "../port/cores";
import { chooseRuleset, chosenRuleset, rulesetLabel } from "../port/ruleset-choice";
import type { Ruleset } from "../port/rulesets";

const states = reactive(new Map<Ruleset, CoreState>());
let downloads: CoreDownloads | null = null;

function cores(): CoreDownloads {
  if (downloads) return downloads;
  const made = new CoreDownloads(
    {
      controlled: () => !!navigator.serviceWorker?.controller,
      kept: async (urls) => (await Promise.all(urls.map((url) => caches.match(url, { ignoreVary: true })))).every(Boolean),
      fetch: async (url, arrived) => {
        const response = await fetch(url);
        // the host answers an address it doesn't have with the app's page
        if (!response.ok || response.headers.get("content-type")?.includes("text/html")) throw new Error(`${url}: ${response.status}`);
        const reader = response.body!.getReader();
        let bytes = 0;
        for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) arrived((bytes += chunk.value.byteLength));
      },
    },
    (ruleset) => {
      const { js, wasm, bytes } = coreFiles(ruleset);
      return [
        { url: js, bytes: bytes.js },
        { url: wasm, bytes: bytes.wasm },
      ];
    },
    (ruleset, state) => states.set(ruleset, state),
  );
  navigator.serviceWorker?.addEventListener("controllerchange", () => made.controlTaken());
  return (downloads = made);
}

/** Null until it's asked for while the service worker keeps it. */
export const coreState = (ruleset: Ruleset): CoreState | null => states.get(ruleset) ?? null;

/** Gets the core kept if it isn't; true once it's ready to load, false if it can't be had. */
export const coreReady = (ruleset: Ruleset): Promise<boolean> => cores().ask(ruleset);

export const preDownload = (ruleset: Ruleset): void => void coreReady(ruleset);

export const coreFailure = (ruleset: Ruleset) => `Couldn't download ${rulesetLabel(ruleset)}. Refresh the page to try again.`;

/** How much of what's downloading has arrived, as a percentage that reaches 100 only once it's all kept. */
export const downloadShare = (done: number, total: number): number => (total > 0 ? Math.min(99, Math.floor((done / total) * 100)) : 0);

/** A button pressed for a version, and the version it waits for. */
export interface Pressed<Button extends string> {
  button: Button;
  ruleset: Ruleset;
}

/** `whenReady` goes once the version is ready; until then `pressed` says which button waits, to show the download. */
export function useWhenReady<Button extends string>() {
  const pressed = shallowRef<Pressed<Button> | null>(null);
  // a press the player has left behind, by going back, doesn't go once its download is in
  onBeforeUnmount(() => (pressed.value = null));
  const whenReady = (button: Button, ruleset: Ruleset, go: () => void) => {
    if (pressed.value && coreState(pressed.value.ruleset)?.stage !== "failed") return;
    const press = { button, ruleset };
    pressed.value = press;
    void coreReady(ruleset).then((ready) => {
      if (!ready || pressed.value !== press) return;
      // a page come back to from the history is pressed afresh
      pressed.value = null;
      go();
    });
  };
  return { pressed, whenReady };
}

/** What a button waiting for a version says while it comes down, or null when it isn't. */
export function downloadingText(pressed: Pressed<string> | null, button: string): string | null {
  const state = pressed?.button === button ? coreState(pressed.ruleset) : null;
  return state?.stage === "downloading" ? `Downloading… ${downloadShare(state.done, state.total)}%` : null;
}

/** The failure to show where a button was pressed, or null. */
export const pressFailure = (pressed: Pressed<string> | null): string | null => (pressed && coreState(pressed.ruleset)?.stage === "failed" ? coreFailure(pressed.ruleset) : null);

/** The ruleset a new game is played on, as the picker last chose it. */
export const chosen = ref<Ruleset>(chosenRuleset());

export function choose(ruleset: Ruleset): void {
  chosen.value = ruleset;
  chooseRuleset(ruleset);
}
