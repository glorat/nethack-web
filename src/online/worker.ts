// An online game, from the worker's side: the server holds it, so it comes back by replay, or from its save if it was saved here.
import type { AuthorityChoice } from "../protocol";
import { writeSaveFiles } from "../worker/replayer";
import type { WorkerMode } from "../worker/mode";
import { onlineAuthority } from "./authority";
import { browserSaves, keepSave, keptSave } from "./kept-save";

export function onlineWorker(choice: Extract<AuthorityChoice, { kind: "online" }>): WorkerMode {
  return {
    authority: (_files, askSeed) => onlineAuthority(choice.game, choice.utcOffset, choice.now, choice.recording, askSeed),
    keptHere: false,
    recording: choice.recording,
    wantsRecordingSoFar: true,
    // until the server has its own, so none cross over from offline games
    bones: () => () => undefined,
    place: (m, _name, files) => writeSaveFiles(m, files),
    keepSave: (text, files) => keepSave(browserSaves, choice.game, __CORE_COMMIT__, text, files),
    keptSave: (text) => keptSave(browserSaves, choice.game, __CORE_COMMIT__, text),
    scores(m) {
      try {
        const log = m.FS.readFile("/save/xlogfile", { encoding: "utf8" }) as string;
        return { record: "", last: log.trimEnd().split("\n").pop() || null };
      } catch {
        return null;
      }
    },
  };
}
