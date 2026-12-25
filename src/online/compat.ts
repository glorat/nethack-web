// Which pages the server lets start or resume an online game. nethack-server copies this file, so it imports nothing.

/**
 * Raise by one whenever a change means the server should stop starting or resuming games for pages from before it.
 * Only those are refused, so everything a page sends during a game must keep working across versions: see nethack-server's README.
 */
export const COMPAT_VERSION = 1;

/** The reason in the details of the server's refusal of a page older than it takes. */
export const OUTDATED = "outdated";
