/** A place in the replay worth jumping to, such as an entry in the game's chronicle. */
export interface ReplayChapter {
  turn: number;
  line: number;
  text: string;
  kind: string;
}

export const REPLAY_SPEEDS = [
  { label: "1×", turnsPerSecond: 2 },
  { label: "4×", turnsPerSecond: 8 },
  { label: "16×", turnsPerSecond: 32 },
  { label: "Max", turnsPerSecond: Infinity },
];
