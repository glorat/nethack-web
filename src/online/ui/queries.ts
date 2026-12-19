import { useMutation, useQuery, useQueryCache } from "@pinia/colada";
import { toValue, type MaybeRefOrGetter } from "vue";
import type { Period } from "../../port/high-scores";
import { keepCopy, lastCopy } from "../last-copy";
import type { FinishedGame } from "../results";
import { deleteFinishedGame, listFinishedGames, loadAchievements, loadLeaderboard } from "../server/api";
import { type Firsts, type Live, loadBoard, loadFirsts, loadLive, loadPlayer, loadRecent, type Recent } from "../server/public-data";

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
  query: () => {
    // kept under what was asked for, whatever's shown by the time it comes
    const asked = name();
    return logged(what, read)().then((list) => {
      keepCopy(asked, list);
      return list;
    });
  },
  placeholderData: () => lastCopy<T>(name()),
});

/** Everyone's best online games, as the server's replay scored them. */
export const useLeaderboard = () => useQuery({ key: ["leaderboard"], ...remembered(() => "leaderboard", "load the leaderboard", loadLeaderboard) });

/** The player's achievements from online games. */
export const useAchievements = () => useQuery({ key: ["achievements"], ...remembered(() => "achievements", "load achievements", loadAchievements) });

/** The player's finished online games, once `enabled`: until a sign-in is finished they're still the anonymous player's. */
export const useFinishedGames = (enabled: MaybeRefOrGetter<boolean>) =>
  useQuery({
    // made only once enabled, so the copy it shows is read after a sign-in has forgotten the one before
    key: () => (toValue(enabled) ? ["finished-games"] : ["finished-games", "not yet"]),
    ...remembered(() => "finished-games", "list finished online games", listFinishedGames),
    enabled: () => toValue(enabled),
  });

/** One of the high score boards. */
export const useBoard = (period: MaybeRefOrGetter<Period>) =>
  useQuery({ key: () => ["board", toValue(period)], ...remembered(() => `board-${toValue(period)}`, "load the high scores", () => loadBoard(toValue(period))) });

/** The games finished most recently. */
export const useRecent = () => useQuery({ key: ["recent"], query: (): Promise<Recent> => logged("load the recent games", loadRecent)() });

/** Who first earned each achievement. */
export const useFirsts = () => useQuery({ key: ["firsts"], query: (): Promise<Firsts> => logged("load the firsts", loadFirsts)() });

/** The online games in progress. */
export const useLive = () => useQuery({ key: ["live"], query: (): Promise<Live> => logged("load the games in progress", loadLive)() });

/** A player's public record, by their handle in any case; null if there's no such player. */
export const usePlayer = (handle: MaybeRefOrGetter<string>) =>
  useQuery({ key: () => ["player", toValue(handle).toLowerCase()], query: () => logged("load a player's record", () => loadPlayer(toValue(handle)))() });

/** Deletes one of the player's finished games; what it counted towards is asked for again. `forget` takes it off their list. */
export function useDeleteGame() {
  const cache = useQueryCache();
  const { mutateAsync } = useMutation({
    mutation: (game: string) => deleteFinishedGame(game),
    onSuccess: (done) => {
      if (done !== "deleted") return;
      for (const key of [["leaderboard"], ["achievements"], ["board"], ["player"]]) void cache.invalidateQueries({ key });
    },
  });
  const forget = (game: string) => {
    const games = cache.getQueryData<FinishedGame[]>(["finished-games"]);
    // a list shown from its last copy is asked for again, as what the server sends next may predate the deletion
    if (!games) return void cache.invalidateQueries({ key: ["finished-games"] });
    cache.setQueryData(
      ["finished-games"],
      games.filter((g) => g.game !== game),
    );
  };
  return { deleteGame: mutateAsync, forget };
}
