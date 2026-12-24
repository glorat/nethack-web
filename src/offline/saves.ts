// Which ruleset's /save holds a character's unfinished game, read from IndexedDB without loading a core.
import { saveDatabase } from "../port/ruleset-choice";

/** The keys a character's game has in a /save: its lock or save, its levels, and its recording. */
function gameKeys(name: string): { range: IDBKeyRange; game: (key: string) => boolean }[] {
  // the core drops what follows a dash, which it reads as role, race, gender and alignment
  const file = `/save/0${name.split("-")[0]}`;
  const recording = `/save/replay/0${name.split("-")[0]}/`;
  return [
    { range: IDBKeyRange.bound(file, `${file}\uffff`), game: (k) => k === file || k.startsWith(`${file}.`) },
    { range: IDBKeyRange.bound(recording, `${recording}\uffff`), game: () => true },
  ];
}

/** Whether a ruleset's database holds the game; a database that isn't there is left uncreated. */
function holds(ruleset: string, name: string): Promise<boolean> {
  return new Promise((resolve) => {
    const open = indexedDB.open(saveDatabase(ruleset));
    open.onupgradeneeded = () => open.transaction?.abort();
    open.onerror = () => resolve(false);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const store = db.transaction("FILE_DATA").objectStore("FILE_DATA");
        const found = gameKeys(name).map(
          ({ range, game }) =>
            new Promise<boolean>((done) => {
              const keys = store.getAllKeys(range);
              keys.onsuccess = () => done(keys.result.some((k) => typeof k === "string" && game(k)));
              keys.onerror = () => done(false);
            }),
        );
        void Promise.all(found).then((each) => resolve(each.includes(true)));
      } catch {
        resolve(false);
      } finally {
        db.close();
      }
    };
  });
}

/** The first of `rulesets` whose /save holds an unfinished game of the character's, or null for none. */
export async function rulesetHolding<R extends string>(name: string, rulesets: readonly R[]): Promise<R | null> {
  for (const ruleset of rulesets) if (await holds(ruleset, name)) return ruleset;
  return null;
}
