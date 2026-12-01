import { ref, watch } from "vue";

/** How long an answer can take before its place says it's coming, so a quick one doesn't flash a placeholder. */
export const SLOW_MS = 400;

/** True once `waiting` has stayed true for SLOW_MS. */
export function useSlow(waiting: () => boolean) {
  const slow = ref(false);
  watch(
    waiting,
    (now, _, onCleanup) => {
      slow.value = false;
      if (!now) return;
      const timer = setTimeout(() => (slow.value = true), SLOW_MS);
      onCleanup(() => clearTimeout(timer));
    },
    { immediate: true },
  );
  return slow;
}
