import { shallowRef, watch } from "vue";
import { coreBase } from "../../port/cores";
import type { Ruleset } from "../../port/rulesets";
import { DEFAULT_TILE_SET, importedTileSet, type TileSet, tileSetFileName, tileSetNamed } from "../../port/tilesets";
import { loadImportedSheet, loadTileSheet, type TileSheet } from "../../tiles";
import { forgetTileSet, importedTileSets, keepTileSet, keptThisVisitOnly, tileSetFile } from "../imported-tiles";

const TILE_SET_KEY = "nethack.tileSet";
// before an imported set's name in TILE_SET_KEY, so one named like a shipped set stays the player's
const IMPORTED_PREFIX = "imported:";

function savedTileSet(): TileSet {
  try {
    const saved = localStorage.getItem(TILE_SET_KEY) ?? "";
    if (saved.startsWith(IMPORTED_PREFIX)) return importedTileSet(saved.slice(IMPORTED_PREFIX.length));
    return tileSetNamed(saved) ?? DEFAULT_TILE_SET;
  } catch {
    return DEFAULT_TILE_SET;
  }
}

export function sameTileSet(a: TileSet, b: TileSet): boolean {
  return a.file === b.file && !!a.imported === !!b.imported;
}

/**
 * The tile set the map is drawn in, and its sheet once loaded: the player's choice, or the game's tile_file option.
 * `say` tells the player in the messages; `broken` is for the default set itself failing to load, which ends the game page.
 * `ruleset` is the game's, for a set served with each core.
 */
export function useTileSets({
  say,
  broken,
  tileFile,
  ruleset,
}: {
  say: (text: string) => void;
  broken: (error: string) => void;
  tileFile: () => string | null;
  ruleset: () => Ruleset;
}) {
  const sheet = shallowRef<TileSheet | null>(null);
  const tileSet = shallowRef(savedTileSet());
  const imported = shallowRef<string[]>([]);
  const listImported = () => importedTileSets().then((sets) => (imported.value = sets));
  void listImported();
  /** save: chosen in Settings; tile_file's choice isn't kept, as it is the option's. */
  const setTileSet = (set: TileSet, save: boolean) => {
    tileSet.value = set;
    if (save)
      try {
        localStorage.setItem(TILE_SET_KEY, set.imported ? IMPORTED_PREFIX + set.file : set.file);
      } catch {}
  };
  /** forget: the saved choice can't load, so it is replaced, not tried again at every start. */
  const tileSetProblem = (name: string, forget: boolean, why?: string) => {
    say(why ?? `The tile set "${name}" can't be used, so the default tile set is shown instead.`);
    setTileSet(DEFAULT_TILE_SET, forget);
  };
  watch(
    [tileSet, ruleset],
    ([set, core], before, onCleanup) => {
      // another core's sheet has its tiles in another order, so none is drawn until this one's comes
      if (set.core && before && core !== before[1]) sheet.value = null;
      // a choice made while this one loads wins, whichever arrives first
      let live = true;
      onCleanup(() => (live = false));
      // the saved choice is forgotten only if the set is gone or broken, not if the browser couldn't be asked this time
      let forget = true;
      const loading = set.imported
        ? tileSetFile(set.file).then(
            (file) => {
              if (!file) throw new Error(`The tile set "${set.file}" isn't in this browser any more, so the default tile set is shown instead.`);
              return loadImportedSheet(set.file, file).catch((e: Error) => {
                throw new Error(`The tile set "${set.file}" can't be used, so the default tile set is shown instead. ${e.message}`);
              });
            },
            () => {
              forget = false;
              throw new Error(`The tile set "${set.file}" couldn't be read from this browser just now, so the default tile set is shown instead.`);
            },
          )
        : loadTileSheet(set.core ? new URL(set.file, coreBase(core)).href : new URL(`${import.meta.env.BASE_URL}tiles/${set.file}`, location.href).href, set.size, set.height ?? set.size);
      loading
        .then((loaded) => live && (sheet.value = loaded))
        .catch((e) => {
          if (!live) return;
          if (set === DEFAULT_TILE_SET) broken(String(e));
          else tileSetProblem(set.file, forget, set.imported ? e.message : undefined);
        });
    },
    { immediate: true },
  );
  // tile_file overrides Settings' choice, as the Guidebook says it overrides the default
  watch(tileFile, (file) => {
    if (file === null) return;
    void importedTileSets().then((mine) => {
      const named = tileSetNamed(file, mine);
      if (named) setTileSet(named, false);
      else tileSetProblem(tileSetFileName(file), false);
    });
  });
  /** True if one of them is now the tile set. */
  const importTileSets = async (files: File[]): Promise<boolean> => {
    let chosen: string | null = null;
    for (const file of files) {
      const name = file.name;
      try {
        URL.revokeObjectURL((await loadImportedSheet(name, file)).image.src);
      } catch (e) {
        say(`"${name}" can't be used as a tile set. ${(e as Error).message}`);
        continue;
      }
      if (imported.value.includes(name) && !confirm(`A tile set named "${name}" is already imported. Replace it?`)) continue;
      if (!(await keepTileSet(name, file))) say(`This browser isn't keeping files for this site, so the tile set "${name}" will be gone when you close this page.`);
      chosen = name;
    }
    await listImported();
    if (chosen === null) return false;
    // the same set again still has to show its new image
    setTileSet(importedTileSet(chosen), !keptThisVisitOnly(chosen));
    return true;
  };
  const removeTileSet = async (set: TileSet) => {
    if (!confirm(`Remove the tile set "${set.file}" from this browser?`)) return;
    await forgetTileSet(set.file);
    await listImported();
    if (sameTileSet(tileSet.value, set)) setTileSet(DEFAULT_TILE_SET, true);
  };
  return { sheet, tileSet, imported, setTileSet, importTileSets, removeTileSet };
}
