// An offline game, from the page's side: the browser keeps everything, and nothing goes anywhere.
import { watchAddress } from "../../port/modes";
import type { PageMode } from "../../ui/mode";
import { SAVED_FAREWELL } from "../../ui/mode";
import { gameAuthority } from "../fixed-inputs";
import { keepLastGame } from "../last-game";
import { offlineGameEnded, offlineGameStarted } from "../progress";
import { rulesetHolding } from "../saves";
import { keepLastEnding, keepScores } from "../scores";
import { RULESETS, type Ruleset } from "../../port/rulesets";

export const SAVE_FAILING = "Your game isn't being saved right now. If you close this page, you may lose your latest moves.";

export function offlineMode(notice: (text: string | null) => void): PageMode {
  let name = "";
  let ruleset: Ruleset | null = null;
  return {
    kind: "offline",
    dropsUnseenKeys: false,
    async start(game) {
      name = game.name;
      // a character has one game at a time, so one under this name already carries on, on its own ruleset
      ruleset = (await rulesetHolding(name, [game.ruleset, ...RULESETS.filter((r) => r !== game.ruleset)])) ?? game.ruleset;
      if (!(await game.ready(ruleset))) return null;
      offlineGameStarted(name, ruleset);
      // best-effort storage can be cleared by the browser, which would take the game with it
      void navigator.storage?.persist?.().catch(() => false);
      return { ruleset, options: game.options, config: game.config, shadowed: game.shadowed, authority: gameAuthority() };
    },
    events(events) {
      for (const e of events) {
        if (e.type === "save_failing") notice(e.failing ? SAVE_FAILING : null);
        if (!ruleset) continue;
        if (e.type === "scores") {
          keepScores(ruleset, e.text);
          if (e.last) keepLastEnding(e.last);
        }
        if (e.type === "game_over" && e.text !== SAVED_FAREWELL) offlineGameEnded(name, ruleset);
      }
    },
    finished(text) {
      keepLastGame(text);
    },
    replayAddress: () => watchAddress("offline"),
    seed: async () => null,
    leaving: async () => {},
    closing() {},
    newGameAddress: () => location.pathname,
  };
}
