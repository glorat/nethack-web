import { expect, test } from "vitest";
import { letterAt, positionalLetters, withLetters } from "../../src/port/letters";
import type { MenuItem } from "../../src/protocol";

const item = (accelerator: string, identifier = 1): MenuItem => ({
  identifier, accelerator, groupAccelerator: "", attr: 0, color: 8, text: "x", tile: -1, preselected: false,
});

test("items with no letter get the next free one, skipping letters in use and headings", () => {
  const items = withLetters("one", [item("", 0), item(""), item("b"), item(""), item("")]);
  expect(items.map((i) => i.accelerator)).toEqual(["", "a", "b", "c", "d"]);
});

test("after z come capitals, up to Z", () => {
  const items = withLetters("any", Array.from({ length: 52 }, () => item("")));
  expect(items[25].accelerator).toBe("z");
  expect(items[26].accelerator).toBe("A");
  expect(items[51].accelerator).toBe("Z");
});

test("a menu too long to letter that way is left to letter by position", () => {
  const items = withLetters("any", Array.from({ length: 53 }, () => item("")));
  expect(items.every((i) => i.accelerator === "")).toBe(true);
});

test("a menu nothing can be picked from gets none", () => {
  expect(withLetters("none", [item("")])[0].accelerator).toBe("");
});

test("positional labels are a to Z and then start again", () => {
  expect([0, 25, 26, 51, 52, 53, 77, 78].map(letterAt)).toEqual([
    "a", "z", "A", "Z", "a", "b", "z", "A",
  ]);
});

test("positional labels follow the displayed order, so sorting relabels by position", () => {
  const items = Array.from({ length: 53 }, (_, i) => ({ ...item(""), identifier: i + 1, text: `${i}` }));
  const order = items.map((_, i) => i).reverse();
  const labels = positionalLetters(items, order, "one");
  expect(order.map((i) => labels.get(i))).toEqual(Array.from({ length: 53 }, (_, i) => letterAt(i)));
  expect(labels.get(order[0])).toBe("a");
  expect(labels.get(order[52])).toBe("a");
});

test("short and read-only menus keep their own letters", () => {
  const short = [item("x"), item("y")];
  expect([...positionalLetters(short, [0, 1], "one").values()]).toEqual(["x", "y"]);
  const read = [item("x"), item("", 0)];
  expect([...positionalLetters(read, [0, 1], "none").values()]).toEqual(["x"]);
});

test("a long menu keeps the core's letters, as a full pack with gold has", () => {
  const letters = "$abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const items = [...letters].map((l, i) => ({ ...item(l), identifier: i + 1 }));
  const labels = positionalLetters(items, items.map((_, i) => i), "one");
  expect(items.map((_, i) => labels.get(i))).toEqual([...letters]);
});

test("in a long menu, rows without a core letter take letters the core's don't use", () => {
  const items = [item("a", 1), item("B", 2), ...Array.from({ length: 60 }, (_, i) => ({ ...item(""), identifier: i + 3 }))];
  const labels = positionalLetters(items, items.map((_, i) => i), "one");
  const positional = items.slice(2).map((_, i) => labels.get(i + 2));
  expect([labels.get(0), labels.get(1)]).toEqual(["a", "B"]);
  expect(positional.slice(0, 3)).toEqual(["b", "c", "d"]);
  expect(positional).not.toContain("a");
  expect(positional).not.toContain("B");
  expect(positional[50]).toBe("b");
});
