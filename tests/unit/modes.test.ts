import { expect, test } from "vitest";
import { homeAddress, placeOf, playAddress, routedLinks, watchAddress } from "../../src/port/modes";
import { pageHeads } from "../../src/port/site-pages";

test("each mode's pages read back as that mode and page, with or without the trailing slash", () => {
  for (const mode of ["online", "offline"] as const) {
    expect(placeOf(homeAddress(mode))).toEqual({ mode, page: "home" });
    expect(placeOf(homeAddress(mode).slice(0, -1))).toEqual({ mode, page: "home" });
    expect(placeOf(playAddress(mode))).toEqual({ mode, page: "play" });
    expect(placeOf(playAddress(mode).slice(0, -1))).toEqual({ mode, page: "play" });
    expect(placeOf(watchAddress(mode))).toEqual({ mode, page: "watch" });
  }
});

test("an address outside both modes is neither", () => {
  for (const path of ["/", "/play/", "/onlinex/", "/online/other/", "/x/online/"]) expect(placeOf(path)).toBeNull();
});

test("a home follows links to its own mode's other pages, and anything else loads a new document", () => {
  const follows = (from: string, href: string) => routedLinks(from).test(href);
  for (const mode of ["online", "offline"] as const) {
    const other = mode === "online" ? "offline" : "online";
    expect(follows(homeAddress(mode), homeAddress(mode))).toBe(true);
    expect(follows(homeAddress(mode), `${homeAddress(mode)}scores/?when=today`)).toBe(true);
    expect(follows(homeAddress(mode), `${homeAddress(mode)}?signin`)).toBe(true);
    for (const href of [homeAddress(other), playAddress(mode), `${playAddress(mode).slice(0, -1)}?name=A`, `${watchAddress(mode)}?game=g`, "/g/abc", "/terms/", "/license.txt", "?x"])
      expect(follows(homeAddress(mode), href), href).toBe(false);
    for (const from of [playAddress(mode), watchAddress(mode)]) expect(follows(from, homeAddress(mode))).toBe(false);
  }
  // the root opens online the first time
  expect(follows("/", "/online/")).toBe(true);
  expect(follows("/", "/offline/")).toBe(false);
  expect(follows("/nowhere/", "/online/")).toBe(false);
});

test("online has a firsts page, and offline has none", () => {
  expect(placeOf("/online/firsts/")).toEqual({ mode: "online", page: "firsts" });
  expect(placeOf("/offline/firsts/")).toBeNull();
  expect(routedLinks("/online/scores/").test("/online/firsts/")).toBe(true);
});

test("online has a page of the games in progress, and offline has none", () => {
  expect(placeOf("/online/playing/")).toEqual({ mode: "online", page: "playing" });
  expect(placeOf("/offline/playing/")).toBeNull();
  expect(routedLinks("/online/").test("/online/playing/")).toBe(true);
});

test("online has a page of what's new, and offline has none", () => {
  expect(placeOf("/online/news/")).toEqual({ mode: "online", page: "news" });
  expect(placeOf("/offline/news/")).toBeNull();
  expect(routedLinks("/online/").test("/online/news/")).toBe(true);
});

test("online has a page of the player's own games, and offline has none", () => {
  expect(placeOf("/online/games/")).toEqual({ mode: "online", page: "games" });
  expect(placeOf("/offline/games/")).toBeNull();
  expect(routedLinks("/online/").test("/online/games/")).toBe(true);
});

test("online has a high scores page, and offline has none", () => {
  expect(placeOf("/online/scores/")).toEqual({ mode: "online", page: "scores" });
  expect(placeOf("/online/scores")).toEqual({ mode: "online", page: "scores" });
  expect(placeOf("/offline/scores/")).toBeNull();
  expect(routedLinks("/online/").test("/online/scores/?when=month")).toBe(true);
  expect(routedLinks("/online/scores/").test("/online/")).toBe(true);
  expect(routedLinks("/online/scores/").test("/online/scores/?when=today")).toBe(true);
  expect(routedLinks("/online/scores/").test("/online/play/")).toBe(false);
});

test("online has a profile for each handle, and offline has none", () => {
  expect(placeOf("/online/players/Thrud/")).toEqual({ mode: "online", page: "players", handle: "Thrud" });
  expect(placeOf("/online/players/kestrel")).toEqual({ mode: "online", page: "players", handle: "kestrel" });
  for (const path of ["/online/players/", "/online/players/ab/", "/online/players/9lives/", "/online/players/a-b/", "/online/players/Thrud/games/", "/offline/players/Thrud/"]) expect(placeOf(path), path).toBeNull();
  expect(routedLinks("/online/scores/").test("/online/players/Thrud/")).toBe(true);
  expect(pageHeads().map(([directory]) => directory)).not.toContain("online/players/");
  expect(pageHeads().filter(([, , game]) => game).map(([directory]) => directory)).toEqual(["online/play/", "online/watch/", "offline/play/", "offline/watch/"]);
});
