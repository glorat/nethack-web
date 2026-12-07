// What the worker leaves to the mode being played: where answers and files come from, and where the game is kept.
import type { SeedReply } from "../protocol";
import type { Authority, Files } from "./authority";
import type { NetHackModule } from "./memory";

/** Asks for the core's next seed, or with `turn`, for one to inject at that turn. */
export type AskSeed = (turn?: number) => Promise<SeedReply>;
/** Asks for the bones for a level, by its file name, or null for none. */
export type AskBones = (level: string) => Promise<Uint8Array | null>;

export interface WorkerMode {
  authority(files: Files, askSeed: AskSeed, askBones: AskBones): Promise<Authority>;
  /**
   * The browser keeps the game: /save lasts in IndexedDB, a game left there unfinished comes back by replay,
   * and one that can't be replayed is the player's to decide about.
   */
  readonly keptHere: boolean;
  /** The recording so far when it's kept elsewhere, as nothing here holds it; empty for a new game. */
  readonly recording: string;
  /** The page has a use for what the recording already held when the game comes back. */
  readonly wantsRecordingSoFar: boolean;
  /** The bones a replay can read, by hash, from the files given; they're only read once one is wanted. */
  bones(files: Files): (hash: string) => Uint8Array | undefined;
  /** Puts what a replay left of the game named in the /save of the core that carries on. */
  place(m: NetHackModule, name: string, files: Map<string, Uint8Array>): void;
  /** Keeps the files a saved game left, with the recording that saved it, where `keptSave` can find them. */
  keepSave?(text: string, files: Map<string, Uint8Array>): Promise<void>;
  /** The files `keepSave` kept for this very recording, to restore instead of replaying it to make them; null to replay. */
  keptSave?(text: string): Promise<Map<string, Uint8Array> | null>;
  /** The high score file a finished game left, and the game log's last line, if they're for the page; online, only the line. */
  scores(m: NetHackModule): { record: string; last: string | null } | null;
}
