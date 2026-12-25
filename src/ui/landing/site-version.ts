import { onBeforeUnmount, onMounted, reactive } from "vue";
import type { SiteUpdate } from "../../port/site-update";
import { updateWhenIdle } from "../../sw/register";

export interface SiteVersion {
  /** Whether the site is kept for offline play. */
  offlineReady: boolean;
  /** How a new version is getting here. */
  update: SiteUpdate;
  /** Whether this page is an older version than one on its way, which a page from the network never is. */
  behind: boolean;
  retry: () => void;
}

/** Whether the site is kept for offline play, and how a new version is getting here; moves to one whenever `busy()` is false. `look` for a page told there's one. */
export function useSiteVersion(busy: () => boolean, look: boolean): SiteVersion {
  const version: SiteVersion = reactive({ offlineReady: false, update: { stage: "none" }, behind: false, retry: () => {} });
  let stop = () => {};
  onMounted(() => {
    if (import.meta.env.PROD) void navigator.serviceWorker?.ready.then(() => (version.offlineReady = true));
    const controlled = import.meta.env.PROD && !!navigator.serviceWorker?.controller;
    const watch = updateWhenIdle(
      busy,
      (update) => {
        version.update = update;
        version.behind = controlled && update.stage !== "none";
      },
      look,
    );
    stop = watch.stop;
    version.retry = watch.retry;
  });
  onBeforeUnmount(() => stop());
  return version;
}
