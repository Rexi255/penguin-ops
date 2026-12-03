import { describe, expect, test } from "vitest";

import { modeRules } from "./mode-rules";

describe("modeRules", () => {
  test("opens the chapters of Story mode one after another, with mail and promotion cards", () => {
    expect(modeRules("story")).toEqual({
      chapters: "one-after-another",
      mail: true,
      promotion: "card",
    });
  });

  test("opens every chapter in Sandbox mode, without mail and with promotion toasts", () => {
    expect(modeRules("sandbox")).toEqual({ chapters: "all-open", mail: false, promotion: "toast" });
  });
});
