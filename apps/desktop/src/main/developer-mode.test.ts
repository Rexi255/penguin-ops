import { describe, expect, test } from "vitest";

import { DEVELOPER_MODE_SWITCH, isDeveloperModeOn } from "./developer-mode";

const ELECTRON = ["/opt/electron/electron", "/home/alice/penguin-ops/apps/desktop"];

describe("isDeveloperModeOn", () => {
  test("is on in a build that is not packaged when started with the switch", () => {
    expect(isDeveloperModeOn(false, [...ELECTRON, DEVELOPER_MODE_SWITCH])).toBe(true);
    expect(isDeveloperModeOn(false, [ELECTRON[0] ?? "", "--lang=de-DE", "--developer-mode"])).toBe(
      true,
    );
  });

  test("is off without the switch", () => {
    expect(isDeveloperModeOn(false, ELECTRON)).toBe(false);
  });

  test("is off in a packaged app, also when started with the switch", () => {
    expect(isDeveloperModeOn(true, ["C:\\PenguinOps\\PenguinOps.exe", DEVELOPER_MODE_SWITCH])).toBe(
      false,
    );
    expect(isDeveloperModeOn(true, ["/opt/PenguinOps/penguin-ops"])).toBe(false);
  });

  test("takes only the exact switch", () => {
    for (const argument of [
      "--developer-mode=1",
      "--Developer-Mode",
      "developer-mode",
      "--developer",
      "/home/alice/--developer-mode",
    ]) {
      expect(isDeveloperModeOn(false, [...ELECTRON, argument])).toBe(false);
    }
  });
});
