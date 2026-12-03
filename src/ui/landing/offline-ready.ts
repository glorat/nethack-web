import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import { updateWhenIdle } from "../../sw/register";

/** Whether the site is kept for offline play; meanwhile moves to a new version whenever `busy()` is false. */
export function useOfflineReady(busy: () => boolean): Ref<boolean> {
  // the app carries its own files
  const ready = ref(__OFFLINE_APP__);
  let stop = () => {};
  onMounted(() => {
    if (import.meta.env.PROD && !__OFFLINE_APP__) navigator.serviceWorker?.ready.then(() => (ready.value = true));
    stop = updateWhenIdle(busy);
  });
  onBeforeUnmount(() => stop());
  return ready;
}
