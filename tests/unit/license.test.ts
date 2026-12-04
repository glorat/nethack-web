import { expect, test } from "vitest";
import core from "../../nethack/dat/license?raw";
import repo from "../../LICENSE?raw";
import served from "../../public/license.txt?raw";
import apache from "../../licenses/apache-2.0.txt?raw";
import handWritten from "../../licenses/not-from-npm.txt?raw";
import { thirdPartyNotices, unshippable } from "../../scripts/third-party-notices";

test("the licence the site and this repository carry is the core's", () => {
  expect(served).toBe(core);
  expect(repo).toBe(core);
});

test("the hand-written notices keep each project's copyright", () => {
  for (const notice of ["Lua.org, PUC-Rio", "Mitchell Hashimoto", "Emscripten authors", "Rich Felker"]) expect(handWritten).toContain(notice);
});

test("a bundled package ships only under a licence on the list, with its text or Apache's", () => {
  expect(
    unshippable([
      { name: "a", version: "1", identifier: "MIT", text: "MIT text" },
      { name: "b", version: "2", identifier: "Apache-2.0" },
    ]),
  ).toEqual([]);
  expect(unshippable([{ name: "c", version: "3", identifier: "GPL-3.0", text: "GPL text" }])).toEqual(["c@3 is under GPL-3.0, which isn't one the site ships"]);
  expect(unshippable([{ name: "d", version: "4" }])).toEqual(["d@4 is under no stated licence, which isn't one the site ships"]);
  expect(unshippable([{ name: "e", version: "5", identifier: "MIT" }])).toEqual(["e@5 has no licence file to show"]);
});

test("the notices hold the hand-written ones, then each package's, then Apache's once for those without their own", () => {
  const text = thirdPartyNotices(
    "Hand-written.",
    [
      { name: "a", version: "1", identifier: "MIT", text: "Copyright A" },
      { name: "b", version: "2", identifier: "Apache-2.0" },
    ],
    apache,
  );
  const order = ["Hand-written.", "a 1, included in the site", "Copyright A", "b 2, included in the site", "TERMS AND CONDITIONS FOR USE"].map((t) => text.indexOf(t));
  expect(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1]))).toBe(true);
  expect(text.split("TERMS AND CONDITIONS FOR USE").length - 1).toBe(1);
  expect(thirdPartyNotices("Hand-written.", [{ name: "a", version: "1", identifier: "MIT", text: "Copyright A" }], apache)).not.toContain("TERMS AND CONDITIONS FOR USE");
});
