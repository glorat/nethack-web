import { onBeforeUnmount, onMounted, type Ref } from "vue";

/**
 * Each key clicks what it's given for, unless something is being typed or a dialog is open; with nothing focused, Enter
 * submits the form, if there is one. What each ref holds, and whether a dialog is open, are read as a key arrives.
 */
export function usePageKeys(keys: Record<string, Ref<HTMLElement | null>>, form: Ref<HTMLFormElement | null> | null, dialogOpen: () => boolean) {
  const onKey = (e: KeyboardEvent) => {
    if (dialogOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, select, textarea, [contenteditable], [role=dialog], [role=menu]")) return;
    if (form && e.key === "Enter" && (target === document.body || target === null)) {
      e.preventDefault();
      form.value?.requestSubmit();
      return;
    }
    const el = keys[e.key.toLowerCase()]?.value;
    if (!el || (el as HTMLButtonElement).disabled) return;
    e.preventDefault();
    el.click();
  };
  // before paint, so a key pressed as soon as the page shows finds it listening
  onMounted(() => addEventListener("keydown", onKey));
  onBeforeUnmount(() => removeEventListener("keydown", onKey));
}
