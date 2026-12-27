import { expect, test } from "vitest";
import { secondsOrNull, textOrNull, when } from "./record-fields";

test("a date no calendar can hold, or not a number, is no date instead of an error", () => {
  for (const bad of [1e300, -1e300, 8.64e12 + 1, NaN, Infinity, "1", {}, null, undefined]) {
    expect(secondsOrNull(bad)).toBeNull();
    expect(when(bad)).toBeNull();
  }
  expect(when(8.64e12)).toContain("UTC");
  expect(when(1798394400.9)).toBe("2026-12-27 18:00:00 UTC");
});

test("only real text counts as text", () => {
  for (const bad of [{}, [], 5, true, "", null, undefined]) expect(textOrNull(bad)).toBeNull();
  expect(textOrNull("ans://a")).toBe("ans://a");
});
