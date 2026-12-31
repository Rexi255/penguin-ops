import { describe, expect, test } from "vitest";

import { loadBundledContent } from "./bundled-content";
import { loadTestContent } from "./test-content";

describe("loadTestContent", () => {
  test("loads the frozen levels of the UI tests with the real UI catalogs", () => {
    const content = loadTestContent();
    expect(content.chapters.map((chapter) => chapter.levels)).toEqual([
      ["first-steps"],
      ["printer-floor2"],
      ["project-folders", "switch-backup", "disk-full"],
      ["room-list"],
      ["server-room-week"],
    ]);
    expect(content.uiCatalogs).toEqual(loadBundledContent().uiCatalogs);
  });
});
