import { onScopeDispose, shallowRef } from "vue";

/** Something shown for a moment, numbered for Vue's lists, since `at` on the page's clock. */
export type Shown<T> = T & { id: number; at: number };

/** Things shown over the map for a moment, each for its own time, perhaps after a delay. */
export function useShown<T extends object>() {
  const shown = shallowRef<Shown<T>[]>([]);
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let ids = 0;
  const later = (ms: number, then: () => void) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      then();
    }, ms);
    timers.add(timer);
  };

  /** Shows each item after `delay` ms, for `ms` ms. */
  const show = (items: readonly T[], ms: number | ((item: T) => number), delay: (item: T) => number = () => 0) => {
    for (const item of items) {
      const id = ++ids;
      const appear = () => {
        const one = { ...item, id, at: performance.now() };
        shown.value = [...shown.value, one];
        later(typeof ms === "number" ? ms : ms(item), () => (shown.value = shown.value.filter((s) => s !== one)));
      };
      const wait = delay(item);
      if (wait > 0) later(wait, appear);
      else appear();
    }
  };

  /** Takes away those showing that `which` picks, as one taking their place comes. */
  const drop = (which: (item: Shown<T>) => boolean) => {
    if (shown.value.some(which)) shown.value = shown.value.filter((s) => !which(s));
  };

  /** Takes them all away, and any still to come. */
  const clear = () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    shown.value = [];
  };
  onScopeDispose(clear);

  return { shown, show, drop, clear };
}
