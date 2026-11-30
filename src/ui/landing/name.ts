import { useEffect, useState } from "preact/hooks";
import { savedName } from "../../port/name";

export type NameState = ReturnType<typeof useName>;

/** The character's name: the one kept here, and the one being typed. A player's handle is a good start for one. */
export function useName(handle: string | null | undefined) {
  const [remembered] = useState(savedName);
  const [changing, setChanging] = useState(!remembered);
  const [name, setName] = useState(remembered);
  useEffect(() => {
    if (handle && !name) setName(handle);
  }, [handle]);
  return { remembered, changing, change: () => setChanging(true), name, setName };
}
