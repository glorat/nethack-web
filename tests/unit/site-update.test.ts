import { expect, test } from "vitest";
import { nextSiteUpdate, type SiteUpdate, type SiteUpdateEvent } from "../../src/port/site-update";

const after = (events: SiteUpdateEvent[], from: SiteUpdate = { stage: "none" }) => events.reduce(nextSiteUpdate, from);
const progress = (done: number): SiteUpdateEvent => ({ kind: "download", done, total: 1000 });

test("a download only moves forward, and shows all of it only once it's all in", () => {
  const shares: (number | null)[] = [];
  let update: SiteUpdate = { stage: "none" };
  for (const event of [{ kind: "found" } as const, progress(100), progress(400), progress(250), progress(999), progress(1000)]) {
    update = nextSiteUpdate(update, event);
    if (update.stage === "downloading") shares.push(update.share);
  }
  expect(shares).toEqual([null, 10, 40, 40, 99, 99]);
  expect(nextSiteUpdate(update, { kind: "downloaded" })).toEqual({ stage: "downloading", share: 100 });
});

test("word of a download comes to nothing before the download is found", () => {
  expect(after([progress(500)])).toEqual({ stage: "none" });
});

test("a version all here stays so, whatever late word of its download arrives", () => {
  const ready = after([{ kind: "found" }, progress(500), { kind: "downloaded" }]);
  expect(after([progress(600), { kind: "failed" }, { kind: "looking" }, { kind: "nothing" }], ready)).toEqual({ stage: "downloading", share: 100 });
});

test("a game open in another tab holds a downloaded version back until it closes", () => {
  const ready = after([{ kind: "found" }, { kind: "downloaded" }]);
  const held = nextSiteUpdate(ready, { kind: "held", held: true });
  expect(held).toEqual({ stage: "held" });
  expect(nextSiteUpdate(held, { kind: "held", held: false })).toEqual({ stage: "downloading", share: 100 });
  expect(after([{ kind: "found" }, { kind: "held", held: true }])).toEqual({ stage: "downloading", share: null });
});

test("a failed download can be tried again, and starts from nothing", () => {
  const failed = after([{ kind: "found" }, progress(700), { kind: "failed" }]);
  expect(failed).toEqual({ stage: "failed" });
  expect(nextSiteUpdate(failed, { kind: "looking" })).toEqual({ stage: "downloading", share: null });
  expect(after([{ kind: "looking" }, { kind: "found" }, progress(200)], failed)).toEqual({ stage: "downloading", share: 20 });
});

test("looking for a new version and finding none leaves nothing to show", () => {
  expect(after([{ kind: "looking" }, { kind: "nothing" }])).toEqual({ stage: "none" });
  expect(after([{ kind: "looking" }, { kind: "found" }, progress(300), { kind: "nothing" }])).toEqual({ stage: "downloading", share: 30 });
});
