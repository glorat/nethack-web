// Reading and saving a recording, whichever mode it came from.
import { LEGACY_RULESET } from "./rulesets";

// not ^ with the m flag, which also matches after a U+2028 in typed text
const TURN_LINE = /(?:^|\n)\d+ T (\d+)/g;

export function lastTurnIn(text: string): number | null {
  let last: string | undefined;
  for (const found of text.matchAll(TURN_LINE)) last = found[1];
  return last === undefined ? null : Number(last);
}

/** The latest turn the recording reaches before this one, or null if none does. */
export function turnBefore(text: string, turn: number): number | null {
  let before: number | null = null;
  for (const found of text.matchAll(TURN_LINE)) {
    const reached = Number(found[1]);
    if (reached >= turn) break;
    before = reached;
  }
  return before;
}

/** What the last `reseed` line holds after its seed, or null if there's none. */
export function lastInjectionIn(text: string): string | null {
  let last: string | undefined;
  for (const found of text.matchAll(/(?:^|\n)\d+ reseed \d+ ?([^\n]*)/g)) last = found[1];
  return last ?? null;
}

/** The ruleset the recording names before its first session, which this build may not have; LEGACY_RULESET if it names none. */
export function rulesetOf(text: string): string {
  const firstSession = text.search(/(?:^|\n)\d+ session /);
  const head = firstSession < 0 ? text : text.slice(0, firstSession);
  return /(?:^|\n)\d+ ruleset (\S+)\r?(?:\n|$)/.exec(head)?.[1] ?? LEGACY_RULESET;
}

/** False for a game whose start wasn't recorded, or one continued from a checkpoint, which never replay. */
export function replayable(text: string): boolean {
  return !/^\d+ session (?:unrecorded|recover) /m.test(text);
}

export function linesIn(text: string): number {
  return text ? text.split("\n").length - 1 : 0;
}

/** A file name for the recording: the hero's name and when the game started. */
export function recordingFileName(text: string): string {
  const name = /^\d+ opt ".*?\bname:([^,"]*)/m.exec(text)?.[1] || "game";
  const started = /^\d+ session (?:new|unrecorded) (\d{4}-\d\d-\d\d)/m.exec(text)?.[1] ?? "";
  return `nethack-${name}${started ? `-${started}` : ""}.txt`;
}

export function downloadRecording(text: string): void {
  downloadText(text, recordingFileName(text));
}

export function downloadText(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
