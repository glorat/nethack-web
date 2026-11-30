// The public high scores' periods. Days and months are UTC, so everyone sees the same board.

export type Period = "all" | "month" | "today";
export const PERIODS: readonly Period[] = ["all", "month", "today"];

/** The period an address's `when` names; all time for anything else. */
export const periodOf = (when: string | undefined): Period => (when === "month" || when === "today" ? when : "all");

/** When games start counting for a period: midnight UTC at the start of this month or day; null for all time. */
export function periodStart(period: Period, now: Date): Date | null {
  if (period === "all") return null;
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), period === "month" ? 1 : now.getUTCDate()));
}

/** Where the server's public data keeps a period's board, under `/v1/`. */
export const boardFile = (period: Period): string => (period === "all" ? "leaderboard.json" : `leaderboard/${period}.json`);
