/** How a new version of the site is getting to this device, as a page shows it. */
export type SiteUpdate =
  | { stage: "none" }
  /** Coming down: `share` is the percentage that has arrived, or null before the first word of it. At 100 it's all here, and moving to it. */
  | { stage: "downloading"; share: number | null }
  /** All here, held back by a game open in another tab. */
  | { stage: "held" }
  | { stage: "failed" };

export type SiteUpdateEvent =
  /** The page is looking for a new version it was told about. */
  | { kind: "looking" }
  /** A new version has begun to download. */
  | { kind: "found" }
  | { kind: "download"; done: number; total: number }
  | { kind: "downloaded" }
  | { kind: "failed" }
  /** The look found no new version. */
  | { kind: "nothing" }
  /** Whether a game open elsewhere holds back the version downloaded. */
  | { kind: "held"; held: boolean };

const ALL: SiteUpdate = { stage: "downloading", share: 100 };
const downloaded = (u: SiteUpdate) => u.stage === "held" || (u.stage === "downloading" && u.share === 100);

export function nextSiteUpdate(update: SiteUpdate, event: SiteUpdateEvent): SiteUpdate {
  switch (event.kind) {
    case "looking":
      return update.stage === "none" || update.stage === "failed" ? { stage: "downloading", share: null } : update;
    case "found":
      return { stage: "downloading", share: null };
    case "download": {
      if (update.stage !== "downloading" || downloaded(update) || event.total <= 0) return update;
      // 100 only once it's all in, as the last bytes can take a moment to be kept
      const share = Math.min(99, Math.floor((event.done / event.total) * 100));
      return { stage: "downloading", share: Math.max(share, update.share ?? 0) };
    }
    case "downloaded":
      return downloaded(update) ? update : ALL;
    case "failed":
      return update.stage === "downloading" && !downloaded(update) ? { stage: "failed" } : update;
    case "nothing":
      return update.stage === "downloading" && update.share === null ? { stage: "none" } : update;
    case "held":
      return downloaded(update) ? (event.held ? { stage: "held" } : ALL) : update;
  }
}
