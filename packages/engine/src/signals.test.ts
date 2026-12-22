import { describe, expect, test } from "vitest";

import { defaultAction, SIGNAL_NUMBERS, signalName, signalNumber } from "./signals";

describe("signals", () => {
  test.each([
    [1, "HUP"],
    [9, "KILL"],
    [15, "TERM"],
    [31, "SYS"],
    [34, "RTMIN"],
    [49, "RTMIN+15"],
    [50, "RTMAX-14"],
    [64, "RTMAX"],
  ])("%i is SIG%s", (number, name) => {
    expect(signalName(number)).toBe(name);
    expect(signalNumber(name)).toBe(number);
  });

  test("numbers without a signal have no name", () => {
    expect([0, 32, 33, 65].map(signalName)).toEqual([undefined, undefined, undefined, undefined]);
    expect(SIGNAL_NUMBERS).toHaveLength(62);
  });

  test("names may have the prefix SIG, small letters and aliases", () => {
    expect(["sigkill", "SIGINT", "cld", "IOT", "poll", "FOO"].map(signalNumber)).toEqual([
      9,
      2,
      17,
      6,
      29,
      undefined,
    ]);
  });

  test.each([
    ["CHLD", "ignore"],
    ["CONT", "continue"],
    ["STOP", "stop"],
    ["TERM", "terminate"],
  ])("%s does %s by default", (name, action) => {
    expect(defaultAction(name)).toBe(action);
  });
});
