// Where a core keeps its games in this browser: /save, held in its ruleset's own IndexedDB database.
import { saveDatabase } from "../port/ruleset-choice";
import type { NetHackModule } from "./memory";

export const SAVE_DIR = "/save";

/** Mounts /save on the core's ruleset's database; the core's paths stay /save, as its sysconf names them. */
export function mountSave(m: NetHackModule): void {
  const idbfs = m.IDBFS as { getDB(name: string, callback: unknown): void };
  const getDB = idbfs.getDB;
  // Emscripten names the database after the mount point
  idbfs.getDB = (name, callback) => getDB(name === SAVE_DIR ? saveDatabase(m.ruleset) : name, callback);
  m.FS.mkdir(SAVE_DIR);
  m.FS.mount(m.IDBFS, {}, SAVE_DIR);
}
