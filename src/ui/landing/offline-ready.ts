import { useEffect, useRef, useState } from "preact/hooks";
import { updateWhenIdle } from "../../sw/register";

/** Whether the site is kept for offline play; meanwhile moves to a new version whenever `busy` is false. */
export function useOfflineReady(busy: boolean): boolean {
  const [ready, setReady] = useState(false);
  const busyNow = useRef(busy);
  busyNow.current = busy;
  useEffect(() => {
    if (import.meta.env.PROD) navigator.serviceWorker?.ready.then(() => setReady(true));
    return updateWhenIdle(() => busyNow.current);
  }, []);
  return ready;
}
