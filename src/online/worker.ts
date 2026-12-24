// An online game, from the worker's side: the server holds it, so it comes back by replay, or from its save if it was saved here.
import type { AuthorityChoice } from "../protocol";
import type { Ruleset } from "../port/rulesets";
import { writeSaveFiles } from "../worker/replayer";
import type { WorkerMode } from "../worker/mode";
import { onlineAuthority } from "./authority";
import { browserSaves, keepSave, keptSave } from "./kept-save";

export function onlineWorker(choice: Extract<AuthorityChoice, { kind: "online" }>, ruleset: Ruleset): WorkerMode {
  return {
    authority: (_files, askSeed, askBones) => onlineAuthority(choice.game, choice.utcOffset, choice.now, choice.recording, askSeed, askBones),
    keptHere: false,
    recording: choice.recording,
    wantsRecordingSoFar: true,
    // the server's, which the page fetched for the recording so far; never this browser's, which offline games left
    bones: () => (hash) => choice.bones?.[hash],
    place: (m, _name, files) => writeSaveFiles(m, files),
    keepSave: (text, files) => keepSave(browserSaves, choice.game, __CORES__[ruleset].commit, text, files),
    keptSave: (text) => keptSave(browserSaves, choice.game, __CORES__[ruleset].commit, text),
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
