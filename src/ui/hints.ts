import { computed, type InjectionKey, ref, shallowRef } from "vue";
import { HINTS, type HintId, hintTip, parseSeen } from "../port/hints";
import { useToggletip } from "./tooltip";

const SEEN_KEY = "nethack.hintsSeen";
const SHOW_KEY = "nethack.showHints";

function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}

export type Hints = ReturnType<typeof useHints>;

/** The page's hints, for each `HintMarker` in it. */
export const HINTS_KEY: InjectionKey<Hints> = Symbol("hints");

/**
 * Hints for a new player: a "?" beside what a hint is about, until the player has opened and closed its popover on this device.
 * `active` is false while nothing should be hinted, as in a replay or after the game ends. `heroKind` is the status panel's.
 */
export function useHints(active: () => boolean, heroKind: () => string) {
  const toggletip = useToggletip();
  const seen = shallowRef(parseSeen(load(SEEN_KEY)));
  const show = ref(load(SHOW_KEY) !== "0");

  const markSeen = (id: HintId) => {
    if (seen.value.has(id)) return;
    const next = new Set(seen.value).add(id);
    store(SEEN_KEY, JSON.stringify([...next]));
    seen.value = next;
  };

  /** What a marker for this hint shows, or null for none. */
  const marker = (id: HintId | null) => {
    if (!id || !active() || !show.value || seen.value.has(id)) return null;
    const tip = hintTip(id, heroKind());
    return { tip, attrs: toggletip.on(tip, HINTS[id].wiki, () => markSeen(id)) };
  };

  return {
    marker,
    toggletip,
    show,
    setShow: (on: boolean) => {
      show.value = on;
      store(SHOW_KEY, on ? null : "0");
    },
    anySeen: computed(() => seen.value.size > 0),
    reset: () => {
      seen.value = new Set();
      store(SEEN_KEY, null);
    },
  };
}
