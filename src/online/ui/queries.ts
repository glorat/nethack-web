import { useQuery, useQueryCache } from "@pinia/colada";
import { toValue, type MaybeRefOrGetter } from "vue";
import type { Period } from "../../port/high-scores";
import { keepCopy, lastCopy } from "../last-copy";
import type { FinishedGame } from "../results";
import { listFinishedGames, loadAchievements, loadLeaderboard } from "../server/api";
import { loadBoard, loadPlayer } from "../server/public-data";

/** A server read that says in the console when it fails; what to show then is the page's. */
const logged =
  <T>(what: string, read: () => Promise<T>) =>
  () =>
    read().catch((e: unknown) => {
      console.warn(`couldn't ${what}`, e);
      throw e;
    });

/** A list read that keeps its last copy, which shows while it's asked for again. */
const remembered = <T>(name: () => string, what: string, read: () => Promise<T[]>) => ({
  query: () =>
    logged(what, read)().then((list) => {
      keepCopy(name(), list);
      return list;
    }),
  placeholderData: () => lastCopy<T>(name()),
});

/** Everyone's best online games, as the server's replay scored them. */
export const useLeaderboard = () => useQuery({ key: ["leaderboard"], ...remembered(() => "leaderboard", "load the leaderboard", loadLeaderboard) });

/** The player's achievements from online games. */
export const useAchievements = () => useQuery({ key: ["achievements"], ...remembered(() => "achievements", "load achievements", loadAchievements) });

/** The player's finished online games, once `enabled`: until a sign-in is finished they're still the anonymous player's. */
export const useFinishedGames = (enabled: MaybeRefOrGetter<boolean>) =>
  useQuery({ key: ["finished-games"], ...remembered(() => "finished-games", "list finished online games", listFinishedGames), enabled: () => toValue(enabled) });

/** One of the high score boards. */
export const useBoard = (period: MaybeRefOrGetter<Period>) =>
  useQuery({ key: () => ["board", toValue(period)], ...remembered(() => `board-${toValue(period)}`, "load the high scores", () => loadBoard(toValue(period))) });

/** A player's public record, by their handle in any case; null if there's no such player. */
export const usePlayer = (handle: MaybeRefOrGetter<string>) =>
  useQuery({ key: () => ["player", toValue(handle).toLowerCase()], query: () => logged("load a player's record", () => loadPlayer(toValue(handle)))() });

/** After a game is deleted: it goes from the player's list, and what it counted towards is asked for again. */
export function useGameDeleted() {
  const cache = useQueryCache();
  return (game: FinishedGame) => {
    cache.setQueryData<FinishedGame[]>(["finished-games"], (games) => {
      const left = (games ?? []).filter((g) => g.game !== game.game);
      keepCopy("finished-games", left);
      return left;
    });
    void cache.invalidateQueries({ key: ["leaderboard"] });
    void cache.invalidateQueries({ key: ["achievements"] });
  };
}
