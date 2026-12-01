import { ref, type Ref, watch } from "vue";
import { savedName } from "../../port/name";

export type NameState = ReturnType<typeof useName>;

/** The character's name: the one kept here, and the one being typed. A player's handle is a good start for one. */
export function useName(handle: () => string | null | undefined): { remembered: string; changing: Ref<boolean>; change: () => void; name: Ref<string> } {
  const remembered = savedName();
  const changing = ref(!remembered);
  const name = ref(remembered);
  watch(
    handle,
    (h) => {
      if (h && !name.value) name.value = h;
    },
    { immediate: true },
  );
  return { remembered, changing, change: () => (changing.value = true), name };
}
