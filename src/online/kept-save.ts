// An online game's save, kept on the device that saved it, so coming back restores it instead of replaying the whole game
// to make it again. The server's recording stays the game: a save is used only with the very recording it was made at.
import { RECORDING_DIR } from "../worker/recorder";

export interface KeptSave {
  game: string;
  /** The core that wrote it. */
  core: string;
  /** The SHA-256 of the recording, up to and including its `end save`. */
  recording: string;
  files: Map<string, Uint8Array>;
}

export interface SaveStore {
  put(save: KeptSave): Promise<void>;
  /** The game's save, if there is one, which is no longer kept. */
  take(game: string): Promise<KeptSave | undefined>;
}

const RECORDING = `${RECORDING_DIR.replace(/^\/save\//, "")}/`;

/** What a replay of the recording would leave in /save: everything but the recording, which the server holds. */
export function gameFiles(files: Map<string, Uint8Array>): Map<string, Uint8Array> {
  return new Map([...files].filter(([path]) => !path.startsWith(RECORDING)));
}

async function sha256(text: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...hash].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function keepSave(store: SaveStore, game: string, core: string, text: string, files: Map<string, Uint8Array>): Promise<void> {
  await store.put({ game, core, recording: await sha256(text), files: gameFiles(files) });
}

/** The save kept for this recording, or null to replay it; either way nothing is kept after. */
export async function keptSave(store: SaveStore, game: string, core: string, text: string): Promise<Map<string, Uint8Array> | null> {
  const kept = await store.take(game);
  if (!kept || kept.core !== core || kept.recording !== (await sha256(text))) return null;
  return kept.files;
}

const DATABASE = "nethack-online-saves";
const STORE = "saves";

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DATABASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "game" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error("blocked"));
  });
}

async function inStore<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await open();
  try {
    const tx = db.transaction(STORE, mode);
    const result = await use(tx.objectStore(STORE));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
    return result;
  } finally {
    db.close();
  }
}

/** The browser's store of kept saves. */
export const browserSaves: SaveStore = {
  put: (save) => inStore("readwrite", (store) => request(store.put(save)).then(() => {})),
  take: (game) =>
    inStore("readwrite", async (store) => {
      const kept = (await request(store.get(game))) as KeptSave | undefined;
      if (kept) await request(store.delete(game));
      return kept;
    }),
};
