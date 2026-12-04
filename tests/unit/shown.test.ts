import { effectScope } from "vue";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useShown } from "../../src/ui/shown";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const inScope = () => {
  const scope = effectScope();
  const shown = scope.run(() => useShown<{ name: string }>())!;
  return { shown, scope };
};
const names = (s: ReturnType<typeof inScope>["shown"]) => s.shown.value.map((t) => t.name);

test("each shows for its own time, after any delay, numbered for Vue's lists", () => {
  const { shown } = inScope();
  shown.show([{ name: "a" }, { name: "b" }], (t) => (t.name === "a" ? 100 : 300), (t) => (t.name === "b" ? 50 : 0));
  expect(names(shown)).toEqual(["a"]);
  vi.advanceTimersByTime(50);
  expect(names(shown)).toEqual(["a", "b"]);
  vi.advanceTimersByTime(50);
  expect(names(shown)).toEqual(["b"]);
  vi.advanceTimersByTime(300);
  expect(names(shown)).toEqual([]);
  shown.show([{ name: "c" }, { name: "c" }], 100);
  const [first, second] = shown.shown.value;
  expect(first.id).not.toBe(second.id);
});

test("one dropped for another goes at once, and clearing takes those still to come too", () => {
  const { shown } = inScope();
  shown.show([{ name: "a" }, { name: "b" }], 100);
  shown.drop((t) => t.name === "a");
  expect(names(shown)).toEqual(["b"]);
  shown.show([{ name: "later" }], 100, () => 50);
  shown.clear();
  vi.advanceTimersByTime(200);
  expect(names(shown)).toEqual([]);
});

test("they go when what showed them does", () => {
  const { shown, scope } = inScope();
  shown.show([{ name: "a" }], 100, () => 50);
  scope.stop();
  vi.advanceTimersByTime(200);
  expect(names(shown)).toEqual([]);
});
