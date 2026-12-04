import { onBeforeUnmount, shallowRef } from "vue";

/** How long the pointer rests before a tooltip shows, for every tooltip the page draws. */
export const TOOLTIP_DELAY = 300;

export interface Shown {
  text: string;
  left: number;
  top: number;
}

/**
 * A tooltip drawn by the page rather than the browser, so its delay is ours.
 * `show` waits TOOLTIP_DELAY, then shows the text at the point given; a later `show` or `hide` cancels it.
 */
export function useTooltip() {
  const shown = shallowRef<Shown | null>(null);
  let pending = 0;

  const hide = () => {
    clearTimeout(pending);
    pending = 0;
    shown.value = null;
  };

  const show = (text: () => string | null | Promise<string | null>, left: number, top: number) => {
    hide();
    const open = async () => {
      const t = await text();
      if (t && pending === timer) shown.value = { text: t, left, top };
    };
    const timer = window.setTimeout(() => void open(), TOOLTIP_DELAY);
    pending = timer;
  };

  onBeforeUnmount(() => clearTimeout(pending));

  return { show, hide, shown };
}

export interface Open extends Shown {
  wiki: string | null;
  el: HTMLElement;
  /** The top of the element it explains, to show above it if there's no room below. */
  above: number;
  onDismissed?: () => void;
}

export type Toggletip = ReturnType<typeof useToggletip>;

/**
 * A toggletip: a click or tap on an element opens its tip in a popover (`TipPopover`), with a link to the NetHack Wiki,
 * closed by a click or tap elsewhere or a key. Screen readers need the tip as hidden text in the element: see `Described`.
 */
export function useToggletip() {
  const open = shallowRef<Open | null>(null);

  const close = () => (open.value = null);
  /** Closed by the player, having read it, as against by a resize or the element going. */
  const dismiss = () => {
    open.value?.onDismissed?.();
    close();
  };

  const on = (tip: string | undefined, wiki?: string, onDismissed?: () => void) =>
    tip
      ? {
          "data-tip": tip,
          "data-wiki": wiki,
          onClick: (e: MouseEvent) => {
            const el = e.currentTarget as HTMLElement;
            const r = el.getBoundingClientRect();
            open.value = { text: tip, wiki: wiki ?? null, left: r.left, top: r.bottom + 4, above: r.top - 4, el, onDismissed };
          },
        }
      : {};

  /** After a change: close if the element went or lost its tip, or show its new text. */
  const sync = () => {
    const o = open.value;
    if (!o) return;
    const tip = o.el.isConnected ? o.el.getAttribute("data-tip") : null;
    if (!tip) return close();
    const wiki = o.el.getAttribute("data-wiki");
    if (tip !== o.text || wiki !== o.wiki) open.value = { ...o, text: tip, wiki };
  };

  return { open, on, sync, close, dismiss };
}
