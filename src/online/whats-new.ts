import data from "./whats-new.yaml";

export interface NewsGroup {
  date: string;
  changes: string[];
}

/** Newest first. */
export const NEWS = data as NewsGroup[];

const KEY = "nethack.whatsNewSeen";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What's wrong with the list's shape, or nothing. */
export function newsProblems(news: unknown): string[] {
  if (!Array.isArray(news) || news.length === 0) return ["not a list of dates"];
  const problems: string[] = [];
  news.forEach((group: unknown, i) => {
    const { date, changes } = (group ?? {}) as Record<string, unknown>;
    if (typeof date !== "string" || !DATE.test(date)) problems.push(`group ${i}: date ${JSON.stringify(date)} isn't a quoted YYYY-MM-DD`);
    else if (i > 0 && !(date < (news[i - 1] as NewsGroup).date)) problems.push(`group ${i}: ${date} isn't older than the group before it`);
    if (!Array.isArray(changes) || changes.length === 0) problems.push(`group ${i}: no changes`);
    else changes.forEach((c: unknown, j) => {
      if (typeof c !== "string" || !c.trim()) problems.push(`group ${i}, change ${j}: empty or not text`);
    });
  });
  return problems;
}

/**
 * The newest group, if the player hasn't closed it or one newer. A first visit has nothing new: everything up to it
 * counts as seen.
 */
export function unseenNews(news: readonly NewsGroup[], seen: string | null, returning: boolean): NewsGroup | null {
  const newest = news[0];
  if (!newest || (seen === null && !returning)) return null;
  return seen === null || newest.date > seen ? newest : null;
}

export function seenNews(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function keepSeenNews(date: string): void {
  try {
    localStorage.setItem(KEY, date);
  } catch {
    // a browser that keeps nothing has every visit as its first, and is shown nothing
  }
}
