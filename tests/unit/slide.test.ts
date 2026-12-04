import { expect, test } from "vitest";
import { coast } from "../../src/port/slide";

test("the view coasts as NetHack Animated's camera does: about 63% of the way in 0.13s, about 99% in 0.6s", () => {
  expect(coast(0.13)).toBeCloseTo(0.63, 2);
  expect(coast(0.6)).toBeCloseTo(0.99, 2);
  expect(coast(0)).toBe(0);
});
