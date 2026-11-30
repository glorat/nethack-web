import type { RefObject } from "preact";
import { useLayoutEffect } from "preact/hooks";

/** A label whose first letter is its key on this page, as the game's menus mark theirs, and words only a screen reader needs. */
export function Keyed({ label, hidden }: { label: string; hidden?: string }) {
  return (
    <>
      <span class="hotkey">{label[0]}</span>
      {label.slice(1)}
      {hidden ? <span class="visually-hidden">{hidden}</span> : null}
    </>
  );
}

/**
 * Each key clicks what it's given for, unless something is being typed or a dialog is open; with nothing focused, Enter
 * submits the form, if there is one. The keys, their refs and `dialogOpen` are taken once, at the first render; what
 * each ref holds, and whether a dialog is open, are read as a key arrives, as an effect re-run after a dialog closes
 * can come after the next key.
 */
export function usePageKeys(keys: Record<string, RefObject<HTMLElement | null>>, form: RefObject<HTMLFormElement | null> | null, dialogOpen: () => boolean) {
  // before paint, so a key pressed as soon as the page shows finds it listening
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, select, textarea, [contenteditable], [role=dialog], [role=menu]")) return;
      if (form && e.key === "Enter" && (target === document.body || target === null)) {
        e.preventDefault();
        form.current?.requestSubmit();
        return;
      }
      const el = keys[e.key.toLowerCase()]?.current;
      if (!el || (el as HTMLButtonElement).disabled) return;
      e.preventDefault();
      el.click();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
}
