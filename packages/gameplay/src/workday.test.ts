import { describe, expect, test } from "vitest";

import {
  DAYLIGHT_STEPS,
  formatWorkdayClock,
  WORKDAY_END,
  WORKDAY_START,
  workdayClock,
  workdayTime,
} from "./workday";

describe("workdayClock", () => {
  test("starts a chapter at 08:30 in the morning and ends it at 17:30 in the evening", () => {
    expect(workdayClock(0, { solved: 0, count: 4 })).toEqual({
      weekday: "Mon",
      minutes: WORKDAY_START,
      daylight: 0,
    });
    expect(workdayClock(0, { solved: 4, count: 4 })).toEqual({
      weekday: "Mon",
      minutes: WORKDAY_END,
      daylight: DAYLIGHT_STEPS - 1,
    });
  });

  test("moves the clock in equal parts per solved ticket, cut to whole minutes", () => {
    expect(formatWorkdayClock(workdayClock(1, { solved: 1, count: 3 }))).toBe("Tue 11:30");
    expect(formatWorkdayClock(workdayClock(1, { solved: 2, count: 7 }))).toBe("Tue 11:04");
    expect(workdayClock(1, { solved: 1, count: 2 }).daylight).toBe(2);
    expect(workdayClock(1, { solved: 1, count: 7 }).daylight).toBe(1);
  });

  test("counts the weekdays from Monday and starts a new week after Friday", () => {
    const days = [0, 1, 2, 3, 4, 5, 9].map(
      (index) => workdayClock(index, { solved: 0, count: 1 }).weekday,
    );
    expect(days).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Mon", "Fri"]);
  });

  test("keeps a chapter without tickets in the morning and never runs past the evening", () => {
    expect(workdayClock(0, { solved: 0, count: 0 })).toMatchObject({ minutes: WORKDAY_START });
    expect(workdayClock(0, { solved: 5, count: 4 })).toMatchObject({
      minutes: WORKDAY_END,
      daylight: DAYLIGHT_STEPS - 1,
    });
  });

  test.each([-1, 0.5, Number.NaN])("rejects the chapter index %s", (index) => {
    expect(() => workdayClock(index, { solved: 0, count: 1 })).toThrow(RangeError);
  });
});

describe("formatWorkdayClock", () => {
  test("writes the weekday and the time with two digits each", () => {
    expect(formatWorkdayClock({ weekday: "Mon", minutes: 9 * 60 + 5, daylight: 0 })).toBe(
      "Mon 09:05",
    );
    expect(formatWorkdayClock({ weekday: "Fri", minutes: 17 * 60 + 30, daylight: 4 })).toBe(
      "Fri 17:30",
    );
  });
});

describe("workdayTime", () => {
  const chapters = ["a", "b", "c", "d", "e", "f"].map((id) => ({
    id,
    levels: [`${id}-1`, `${id}-2`],
  }));
  const at = (level: string, ...solved: string[]) =>
    new Date(workdayTime(chapters, level, new Set(solved))).toISOString();

  test("is the time the clock shows, from the game's first Monday on", () => {
    expect(at("a-1")).toBe("2026-01-05T08:30:00.000Z");
    expect(at("a-1", "a-1")).toBe("2026-01-05T13:00:00.000Z");
    expect(at("a-2", "a-1", "a-2")).toBe("2026-01-05T17:30:00.000Z");
    expect(at("b-1", "a-1", "a-2")).toBe("2026-01-06T08:30:00.000Z");
  });

  test("goes on with the Monday of the next week after the fifth chapter", () => {
    expect(at("e-1")).toBe("2026-01-09T08:30:00.000Z");
    expect(at("f-1")).toBe("2026-01-12T08:30:00.000Z");
  });

  test("rejects a level that no chapter has", () => {
    expect(() => at("gone")).toThrow('no chapter has the level "gone"');
  });
});
