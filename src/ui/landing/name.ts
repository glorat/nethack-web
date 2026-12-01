import { ref, type Ref, watch } from "vue";
import { savedName } from "../../port/name";

export type NameState = ReturnType<typeof useName>;

/** The character's name: the one kept here, or else the player's handle, and the one being typed. */
export function useName(handle: () => string | null | undefined): { remembered: Ref<string>; changing: Ref<boolean>; change: () => void; name: Ref<string> } {
  const remembered = ref(savedName());
  const changing = ref(!remembered.value);
  const name = ref(remembered.value);
  watch(
    handle,
    (h) => {
      if (!h || remembered.value || name.value) return;
      remembered.value = name.value = h;
      changing.value = false;
    },
    { immediate: true },
  );
  return { remembered, changing, change: () => (changing.value = true), name };
}
