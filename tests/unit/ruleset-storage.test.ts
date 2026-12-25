import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { offlineGameEnded, offlineGameStarted, offlineGameUnder } from "../../src/offline/progress";
import { keepLastEnding, keepScores, lastEnding, savedScores } from "../../src/offline/scores";
import { askedRuleset, chooseRuleset, chosenRuleset, saveDatabase } from "../../src/port/ruleset-choice";
import { LEGACY_RULESET, NEWEST_RULESET } from "../../src/port/rulesets";

vi.mock("../../src/port/rulesets", () => import("./two-rulesets"));

const SCORE = "5.0.0 1234 0 3 3 0 16 1 20261102 20261101 0 Val Hum Fem Law Agnes,killed by a newt, while sleeping";
const ENDING = "version=5.0.0\tpoints=1234\tdeathdnum=0\tdeathlev=3\tname=Agnes\tdeath=killed by a newt\tdeathdate=20261102\tbirthdate=20261101";
const OTHER = NEWEST_RULESET;
const UNKNOWN = "nethack-9.9.9";

let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

test("what this browser kept before there were rulesets is the legacy ruleset's, where it was", () => {
  stored.set("nethack-web.offlineGames", JSON.stringify(["Agnes"]));
  stored.set("nethack-web.scores", SCORE);
  stored.set("nethack-web.lastEnding", ENDING);
  expect(offlineGameUnder("Agnes")).toBe(LEGACY_RULESET);
  expect(savedScores()).toMatchObject([{ name: "Agnes", points: 1234 }]);
  expect(lastEnding()).toMatchObject({ name: "Agnes", points: 1234 });
  expect(saveDatabase(LEGACY_RULESET)).toBe("/save");
});

test("each ruleset keeps its own unfinished games, apart from the others'", () => {
  offlineGameStarted("Agnes", LEGACY_RULESET);
  offlineGameStarted("Bert", OTHER);
  expect(offlineGameUnder("Bert")).toBe(OTHER);
  offlineGameEnded("Agnes", OTHER);
  expect(offlineGameUnder("Agnes")).toBe(LEGACY_RULESET);
  offlineGameEnded("Agnes", LEGACY_RULESET);
  expect(offlineGameUnder("Agnes")).toBeNull();
  expect(saveDatabase(OTHER)).toBe(`/save@${OTHER}`);
});

test("the scores shown are every ruleset's in one list, best first, and the last game is the last on any", () => {
  keepScores(LEGACY_RULESET, SCORE);
  keepScores(OTHER, SCORE.replace("Agnes,", "Bert,").replace(" 1234 ", " 5678 "));
  keepScores(LEGACY_RULESET, SCORE.replace("Agnes,", "Cora,").replace(" 1234 ", " 99 "));
  expect(savedScores().map((s) => [s.name, s.points])).toEqual([["Bert", 5678], ["Cora", 99]]);
  keepLastEnding(ENDING);
  keepLastEnding(ENDING.replace("name=Agnes", "name=Bert"));
  expect(lastEnding()).toMatchObject({ name: "Bert" });
});

test("a new game is on the ruleset its address names, else the one last chosen here, else the newest", () => {
  expect(askedRuleset("?name=A")).toBe(NEWEST_RULESET);
  chooseRuleset(LEGACY_RULESET);
  expect(askedRuleset("")).toBe(LEGACY_RULESET);
  expect(askedRuleset(`?ruleset=${NEWEST_RULESET}`)).toBe(NEWEST_RULESET);
});

test("a ruleset this build can't play is never played, whether asked for or kept", () => {
  expect(askedRuleset(`?ruleset=${UNKNOWN}`)).toBeNull();
  expect(askedRuleset("?ruleset=")).toBeNull();
  stored.set("nethack-web.ruleset", UNKNOWN);
  expect(chosenRuleset()).toBe(NEWEST_RULESET);
});
