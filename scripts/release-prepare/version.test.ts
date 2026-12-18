import { describe, expect, test } from "vitest";

import { ReleaseError } from "../release-notes/notes.ts";
import { compareVersions, parseVersion } from "./version.ts";

describe("parseVersion", () => {
  test.each(["0.1.0", "1.12.3", "0.2.0-rc.1", "1.0.0-alpha", "1.0.0-0.3.7", "1.0.0-x-y.1"])(
    "accepts %s",
    (version) => {
      expect(parseVersion(version)).toBe(version);
    },
  );

  test.each([
    "v0.1.0",
    "0.1",
    "0.1.0.1",
    "01.1.0",
    "0.01.0",
    "0.1.00",
    "0.1.0-",
    "0.1.0-rc..1",
    "0.1.0-rc.01",
    "0.1.0+build.1",
    " 0.1.0",
    "",
  ])("refuses %j", (version) => {
    expect(() => parseVersion(version)).toThrow(ReleaseError);
    expect(() => parseVersion(version)).toThrow(`"${version}" is not a version`);
  });
});

describe("compareVersions", () => {
  // The order of SemVer 2.0.0, §11, and a few more steps.
  const ordered = [
    "0.0.0",
    "0.1.0-rc.1",
    "0.1.0",
    "0.1.1",
    "0.2.0",
    "0.10.0",
    "1.0.0-0.3.7",
    "1.0.0-alpha",
    "1.0.0-alpha.1",
    "1.0.0-alpha.beta",
    "1.0.0-beta",
    "1.0.0-beta.2",
    "1.0.0-beta.11",
    "1.0.0-rc.1",
    "1.0.0",
    "2.0.0",
    "10.0.0",
  ];

  test("orders versions by precedence", () => {
    const shuffled = [...ordered].reverse();
    expect(shuffled.sort(compareVersions)).toEqual(ordered);
  });

  test.each(ordered.slice(1).map((later, index) => [ordered[index] ?? "", later]))(
    "%s comes before %s",
    (earlier, later) => {
      expect(compareVersions(earlier, later)).toBe(-1);
      expect(compareVersions(later, earlier)).toBe(1);
    },
  );

  test("treats equal versions as equal", () => {
    expect(compareVersions("0.1.0", "0.1.0")).toBe(0);
    expect(compareVersions("0.1.0-rc.1", "0.1.0-rc.1")).toBe(0);
  });

  test("refuses a text that is not a version", () => {
    expect(() => compareVersions("0.1.0", "next")).toThrow('"next" is not a version');
  });
});
