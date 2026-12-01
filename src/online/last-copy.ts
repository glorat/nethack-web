// a new version when a kept list's shape changes, so a copy in the old shape is never shown
const PREFIX = "nethack-web.lastCopy.1.";
/** The lists that are the player's own, or mark their games: another player here mustn't see them. */
const OWN = ["leaderboard", "achievements", "finished-games"];

/**
 * The last copy of a list the server sent, to show at once on the next visit while it's asked for again. Only for
 * showing: what the server says next replaces it.
 */
export function lastCopy<T>(name: string): T[] | undefined {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(PREFIX + name) ?? "null");
    return Array.isArray(kept) ? (kept as T[]) : undefined;
  } catch {
    return undefined;
  }
}

export function keepCopy(name: string, list: unknown[]): void {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify(list));
  } catch {
    // a browser that keeps nothing shows the list once it comes
  }
}

/** On signing out, or once the server says the player here is someone else. */
export function forgetOwnCopies(): void {
  try {
    for (const name of OWN) localStorage.removeItem(PREFIX + name);
  } catch {}
}
