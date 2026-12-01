import { inject, type InjectionKey, onBeforeUnmount, watchEffect } from "vue";
import type { GameMode } from "../../port/modes";
import type { AccountState } from "../../online/ui/useAccount";

/** What the frame around a mode's pages shares with the page inside it. */
export interface Frame {
  mode: GameMode;
  account: AccountState;
  offlineReady: boolean;
  /** Whether any dialog is open, the frame's or the page's. */
  dialogOpen: () => boolean;
  /** What the page is doing: typing something a reload to a new version would lose, or showing one of its own dialogs. */
  pageState: { busy: boolean; dialogOpen: boolean };
}

export const FRAME: InjectionKey<Frame> = Symbol("frame");

export const useFrame = () => inject(FRAME)!;

/** Tells the frame what the page is doing, until the page goes, so the next page doesn't inherit it. */
export function usePageState(state: () => { busy: boolean; dialogOpen: boolean }) {
  const frame = useFrame();
  watchEffect(() => Object.assign(frame.pageState, state()));
  onBeforeUnmount(() => Object.assign(frame.pageState, { busy: false, dialogOpen: false }));
}
