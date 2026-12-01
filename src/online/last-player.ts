import type { Profile } from "./account";

const KEY = "nethack-web.lastPlayer";

/**
 * Who the online home last found playing here, to show at once while it asks again. Only for showing: nothing trusts
 * it. Not their email, which would outlast their session here.
 */
export function lastPlayer(): Profile | null {
  try {
    const p: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (typeof p !== "object" || p === null) return null;
    const { signedIn, handle } = p as Record<string, unknown>;
    if (typeof signedIn !== "boolean" || !(handle === null || typeof handle === "string")) return null;
    return { signedIn, handle, email: null, request: null };
  } catch {
    return null;
  }
}

export function keepLastPlayer(profile: Profile | null): void {
  try {
    if (profile) localStorage.setItem(KEY, JSON.stringify({ signedIn: profile.signedIn, handle: profile.handle }));
    else localStorage.removeItem(KEY);
  } catch {
    // a browser that keeps nothing shows the player once they're known
  }
}

/** Whether `now` can be the player `before` was: signed in or not alike, and a handle granted to one without counts as them. */
export function samePlayer(before: Pick<Profile, "signedIn" | "handle"> | null, now: Pick<Profile, "signedIn" | "handle">): boolean {
  return before !== null && now.signedIn === before.signedIn && (before.handle === null || now.handle === before.handle);
}
