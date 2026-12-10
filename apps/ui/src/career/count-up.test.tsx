// @vitest-environment jsdom
// Tests of numbers that count up (ADR 0137): the start value, a count after growth that ends on
// the new value, a count of zero length, a fall that shows at once, a new target in the middle of
// a count, and the duration read from a token of the root.
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { easeOut, motionDuration, useCountUp } from "./count-up";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.documentElement.style.removeProperty("--test-duration");
});

/** Renders the hook with a fixed duration and returns its view and the asked durations. */
function renderCount(initial: number, length: number) {
  const duration = vi.fn(() => length);
  const view = renderHook(({ target }: { target: number }) => useCountUp(target, duration), {
    initialProps: { target: initial },
  });
  return { view, duration };
}

describe("useCountUp", () => {
  test("shows the first value at once without asking for a duration", () => {
    const { view, duration } = renderCount(100, 700);
    expect(view.result.current).toBe(100);
    expect(duration).not.toHaveBeenCalled();
  });

  test("counts up from the old value and ends exactly on the new one", () => {
    const { view, duration } = renderCount(100, 700);
    view.rerender({ target: 200 });
    expect(duration).toHaveBeenCalledOnce();
    expect(view.result.current).toBe(100);
    const seen: number[] = [];
    for (let frame = 0; frame < 60; frame += 1) {
      act(() => {
        vi.advanceTimersToNextFrame();
      });
      seen.push(view.result.current);
    }
    expect(seen.at(-1)).toBe(200);
    // It climbs and never goes past the new value or back.
    expect(seen.some((value) => value > 100 && value < 200)).toBe(true);
    for (const [index, value] of seen.entries()) {
      expect(value).toBeLessThanOrEqual(200);
      expect(value).toBeGreaterThanOrEqual(seen[index - 1] ?? 100);
    }
  });

  test("shows a growth at once when the duration is zero, as with reduce motion", () => {
    const { view } = renderCount(100, 0);
    view.rerender({ target: 150 });
    expect(view.result.current).toBe(150);
  });

  test("shows a fall at once without asking for a duration", () => {
    const { view, duration } = renderCount(300, 700);
    view.rerender({ target: 0 });
    expect(view.result.current).toBe(0);
    expect(duration).not.toHaveBeenCalled();
  });

  test("continues from the shown value when the target grows again during a count", () => {
    const { view } = renderCount(0, 700);
    view.rerender({ target: 100 });
    for (let frame = 0; frame < 5; frame += 1) {
      act(() => {
        vi.advanceTimersToNextFrame();
      });
    }
    const shown = view.result.current;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(100);
    view.rerender({ target: 300 });
    expect(view.result.current).toBe(shown);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(view.result.current).toBe(300);
  });
});

describe("easeOut", () => {
  test("starts at 0, ends at 1 and is past half way early", () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(0.2)).toBeGreaterThan(0.5);
  });
});

describe("motionDuration", () => {
  test.each([
    ["700ms", 700],
    ["0.7s", 700],
    ["0ms", 0],
    ["fast", 0],
  ])("reads %s as %i ms", (value, expected) => {
    document.documentElement.style.setProperty("--test-duration", value);
    expect(motionDuration("--test-duration")).toBe(expected);
  });

  test("reads an unset token as 0", () => {
    expect(motionDuration("--test-duration")).toBe(0);
  });
});
