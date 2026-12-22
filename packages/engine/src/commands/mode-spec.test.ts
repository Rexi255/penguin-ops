import { describe, expect, test } from "vitest";

import { adjustMode, parseMode } from "./mode-spec";

/** The mode after `spec`, in octal, or "invalid". */
function change(spec: string, mode: number, isDirectory = false, umask = 0o022): string {
  const changes = parseMode(spec);
  return changes === undefined
    ? "invalid"
    : adjustMode(mode, isDirectory, umask, changes).toString(8);
}

describe("modes for files", () => {
  test.each([
    ["755", 0o644, "755"],
    ["0", 0o644, "0"],
    ["4755", 0o644, "4755"],
    ["u+x", 0o644, "744"],
    ["+x", 0o644, "755"],
    ["+w", 0o444, "644"],
    ["a+w", 0o444, "666"],
    ["go-r", 0o644, "600"],
    ["go=", 0o755, "700"],
    ["u=rwx,g=rx,o=", 0o644, "750"],
    ["ug+w-x", 0o755, "665"],
    ["g=u", 0o640, "660"],
    ["o=g-w", 0o670, "675"],
    ["=u", 0o500, "555"],
    ["a+X", 0o644, "644"],
    ["a+X", 0o744, "755"],
    ["u+s,g+s,+t", 0o755, "7755"],
    ["g-s", 0o6755, "4755"],
    ["=644", 0o777, "644"],
    ["+111", 0o644, "755"],
    ["u+", 0o644, "644"],
  ])("%s on %o gives %s", (spec, mode, expected) => {
    expect(change(spec, mode)).toBe(expected);
  });
});

describe("modes for directories", () => {
  test.each([
    ["755", 0o2775, "2755"],
    ["00755", 0o2775, "755"],
    ["g-s", 0o2775, "775"],
    ["g=rx", 0o2775, "2755"],
    ["a+X", 0o600, "711"],
  ])("%s on %o gives %s", (spec, mode, expected) => {
    expect(change(spec, mode, true)).toBe(expected);
  });
});

test.each(["", "8", "758", "77777", "u", "x", "u+y", "u+x,", "ux", "u+7", "+7+x", "u+gw", "z+x"])(
  "refuses %j",
  (spec) => {
    expect(change(spec, 0o644)).toBe("invalid");
  },
);
