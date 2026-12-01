import { ref, watch } from "vue";
import type { FinishedGame } from "../results";
import { listFinishedGames } from "../server/api";

/** The player's finished online games, loaded once for the frames that show them. */
export function useFinishedGames(shown: () => boolean) {
  const games = ref<FinishedGame[] | null>(null);
  watch(
    shown,
    (now) => {
      if (!now) return;
      listFinishedGames().then(
        (found) => (games.value = found),
        // offline play has to work without the server, so this says nothing
        (e) => console.warn("couldn't list finished online games", e),
      );
    },
    { immediate: true },
  );
  return games;
}

export const endedOn = (at: number) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" });

export const described = ({ name, endedAt }: FinishedGame) => `${name}'s game of ${endedOn(endedAt)}`;
