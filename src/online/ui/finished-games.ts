import type { FinishedGame } from "../results";

export const endedOn = (at: number) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" });

export const described = ({ name, endedAt }: FinishedGame) => `${name}'s game of ${endedOn(endedAt)}`;
