import { fromBase64, namedBones } from "../../port/debug-package";
import { LogUploader, type LogPosition, type UploadDeps, type WriteResult } from "../upload";
import type { Profile } from "../account";
import type { Achievement } from "../achievements";
import { forgetOwnCopies } from "../last-copy";
import type { FinishedGame, LeaderboardEntry } from "../results";
import { type GameSummary, loadGames, type OnlineDeps, OnlineSession } from "../session";

/** Only ever loaded for an online game, so offline play never touches it. */
const server = () => import("./firebase");

export function createUploader(game: string, position: LogPosition, notice: UploadDeps["notice"]): LogUploader {
  let introduced = false;
  return new LogUploader(
    {
      now: () => Date.now(),
      notice,
      async write(game, id, lines, sentAt): Promise<WriteResult> {
        try {
          const firebase = await server();
          const result = await firebase.writeBatch(game, id, lines, sentAt);
          if (!introduced) {
            introduced = true;
            void firebase.whoami().then((uid) => (document.documentElement.dataset.serverUid = uid));
          }
          return result;
        } catch (e) {
          console.warn("upload failed", e);
          return "failed";
        }
      },
    },
    game,
    position,
  );
}

export function createOnlineSession(waiting: OnlineDeps["waiting"]): OnlineSession {
  return new OnlineSession({
    now: () => Date.now(),
    waiting,
    listGames: async (input) => (await server()).listGames(input),
    startGame: async (input) => (await server()).startGame(input),
    resumeGame: async (input) => (await server()).resumeGame(input),
    seed: async (input) => (await server()).seed(input),
    bones: async (input) => (await server()).bones(input),
    bonesFile: async (input) => (await server()).bonesFile(input),
  });
}

export const listOnlineGames = (): Promise<GameSummary[]> => loadGames({ now: () => Date.now(), listGames: async (input) => (await server()).listGames(input) });

/** Scores a game that has just ended, through the batch that ended it. */
export const scoreFinishedGame = async (game: string, through: string) => (await server()).scoreGame({ game, through, sentAt: Date.now() });

/** The player's finished games, latest first; asking waits for no one, as there's nothing to hold up. */
export const listFinishedGames = async (): Promise<FinishedGame[]> => (await (await server()).finishedGames({ sentAt: Date.now() })).games;

/** Deletes a finished online game, or says it's still being saved and can't be yet. One already gone counts as deleted. */
export async function deleteFinishedGame(game: string): Promise<"deleted" | "unsaved"> {
  try {
    await (await server()).deleteGame({ game, sentAt: Date.now() });
    return "deleted";
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "functions/failed-precondition") return "unsaved";
    if (code === "functions/not-found") return "deleted";
    throw e;
  }
}

/** The best-scoring games on the server, best first. */
export const loadLeaderboard = async (): Promise<LeaderboardEntry[]> => (await (await server()).leaderboard({ sentAt: Date.now() })).entries;

/** The server's achievements, with when the player earned each. */
export const loadAchievements = async (): Promise<Achievement[]> => (await (await server()).achievements()).achievements;

/** The bones a recording loaded, by hash, as far as the server has them, for watching it. */
export async function bonesForReplay(recording: string): Promise<Record<string, Uint8Array>> {
  const hashes = namedBones(recording);
  if (!hashes.length) return {};
  const firebase = await server();
  const found = await Promise.all(hashes.map(async (hash) => [hash, await firebase.bonesFile({ hash, sentAt: Date.now() })] as const));
  return Object.fromEntries(found.flatMap(([hash, file]) => (file ? [[hash, fromBase64(file.bones)]] : [])));
}

/** A finished game's recording, or null if the server won't give one yet. */
export const finishedGameRecording = async (game: string): Promise<string | null> =>
  (await (await server()).watchGame({ game, sentAt: Date.now() }))?.recording ?? null;

/** Whether the player is signed in, their handle, and their latest request for one. */
export const loadProfile = async (): Promise<Profile> => (await server()).profile();

export type { SignInReturn } from "./firebase";

export const createAccountWithGoogle = async (): Promise<void> => (await server()).createAccountWithGoogle();

// signing in to an account the player already has makes this page that account's, so what was kept for the player before isn't theirs

export const signInWithGoogle = async (): Promise<void> => {
  await (await server()).signInWithGoogle();
  forgetOwnCopies();
};

export const finishSignIn = async () => {
  const back = await (await server()).finishSignIn();
  if (back.kind === "signed in") forgetOwnCopies();
  return back;
};

export const createAccount = async (email: string, password: string): Promise<void> => (await server()).createAccount(email, password);

export const signInWithPassword = async (email: string, password: string): Promise<void> => {
  await (await server()).signInWithPassword(email, password);
  forgetOwnCopies();
};

export const resendVerification = async (): Promise<void> => (await server()).resendVerification();

export const resetPassword = async (email: string): Promise<void> => (await server()).resetPassword(email);

export const forgetAddress = async (): Promise<boolean> => (await server()).forgetAddress();

export const signOut = async (): Promise<void> => (await server()).signOut();

/** Asks for a handle, which the server grants or not in its own time; the profile says which. */
export const askForHandle = async (handle: string): Promise<void> => {
  await (await server()).requestHandle({ handle, sentAt: Date.now() });
};
