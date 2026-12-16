import { describe, expect, test } from "vitest";

import { modeRules } from "./mode-rules";

describe("modeRules", () => {
  test("opens the chapters of Story mode one after another, the playground after the first, with mail and promotion cards", () => {
    expect(modeRules("story")).toEqual({
      chapters: "one-after-another",
      playground: "after-first-chapter",
      mail: true,
      promotion: "card",
    });
  });

  test("opens every chapter and the playground in Sandbox mode, without mail and with promotion toasts", () => {
    expect(modeRules("sandbox")).toEqual({
      chapters: "all-open",
      playground: "from-start",
      mail: false,
      promotion: "toast",
    });
  });
});
