import { describe, expect, test } from "vitest";

import { releaseNotes, ReleaseError } from "../release-notes/notes.ts";
import { isIsoDate, releaseChangelog } from "./changelog.ts";

const changelog = [
  "# Changelog",
  "",
  "Intro text.",
  "",
  "## [Unreleased]",
  "",
  "### Added",
  "",
  "- Chapter 3.",
  "- The `find` command,",
  "  with a second line.",
  "",
  "### Changed",
  "",
  "### Fixed",
  "",
  "- A typo.",
  "",
  "## [0.1.0] - 2027-01-15",
  "",
  "### Added",
  "",
  "- The first three chapters.",
  "",
].join("\n");

describe("releaseChangelog", () => {
  test("moves the entries into the release's section and leaves Unreleased empty", () => {
    expect(releaseChangelog(changelog, "0.2.0", "2027-03-01")).toBe(
      [
        "# Changelog",
        "",
        "Intro text.",
        "",
        "## [Unreleased]",
        "",
        "## [0.2.0] - 2027-03-01",
        "",
        "### Added",
        "",
        "- Chapter 3.",
        "- The `find` command,",
        "  with a second line.",
        "",
        "### Fixed",
        "",
        "- A typo.",
        "",
        "## [0.1.0] - 2027-01-15",
        "",
        "### Added",
        "",
        "- The first three chapters.",
        "",
      ].join("\n"),
    );
  });

  test("writes a section that the release workflow reads as the release notes", () => {
    const released = releaseChangelog(changelog, "0.2.0", "2027-03-01");
    expect(releaseNotes(released, "0.2.0")).toBe(
      "### Added\n\n- Chapter 3.\n- The `find` command,\n  with a second line.\n\n### Fixed\n\n- A typo.\n",
    );
    expect(() => releaseNotes(released, "Unreleased")).toThrow("is empty");
  });

  test("releases the first version, with nothing below Unreleased", () => {
    expect(
      releaseChangelog(
        "# Changelog\r\n\r\n## [Unreleased]\r\n\r\n- First.\r\n",
        "0.1.0",
        "2027-01-15",
      ),
    ).toBe("# Changelog\n\n## [Unreleased]\n\n## [0.1.0] - 2027-01-15\n\n- First.\n");
  });

  test("keeps text above the first subsection", () => {
    expect(
      releaseChangelog(
        "## [Unreleased]\n\nThe big one.\n\n### Added\n\n- A.\n",
        "1.0.0",
        "2027-06-01",
      ),
    ).toBe("## [Unreleased]\n\n## [1.0.0] - 2027-06-01\n\nThe big one.\n\n### Added\n\n- A.\n");
  });

  test("refuses a changelog without an Unreleased section", () => {
    expect(() =>
      releaseChangelog("# Changelog\n\n## [0.1.0]\n\n- A.\n", "0.2.0", "2027-03-01"),
    ).toThrow('CHANGELOG.md has no section "## [Unreleased]".');
  });

  test("refuses an Unreleased section without entries", () => {
    const empty = "## [Unreleased]\n\n### Added\n\n## [0.1.0] - 2027-01-15\n\n- A.\n";
    expect(() => releaseChangelog(empty, "0.2.0", "2027-03-01")).toThrow(ReleaseError);
    expect(() => releaseChangelog(empty, "0.2.0", "2027-03-01")).toThrow(
      'The section "## [Unreleased]" of CHANGELOG.md has no entry; there is nothing to release.',
    );
  });

  test("refuses a version that already has a section", () => {
    expect(() => releaseChangelog(changelog, "0.1.0", "2027-03-01")).toThrow(
      'CHANGELOG.md already has a section "## [0.1.0]".',
    );
  });

  test("refuses a date that is not YYYY-MM-DD", () => {
    expect(() => releaseChangelog(changelog, "0.2.0", "1.3.2027")).toThrow(
      '"1.3.2027" is not a date; expected YYYY-MM-DD.',
    );
  });
});

describe("isIsoDate", () => {
  test.each(["2027-01-15", "2028-02-29", "2026-12-31"])("accepts %s", (date) => {
    expect(isIsoDate(date)).toBe(true);
  });

  test.each(["2027-02-29", "2027-13-01", "2027-00-10", "2027-04-31", "2027-1-15", "27-01-15", ""])(
    "refuses %j",
    (date) => {
      expect(isIsoDate(date)).toBe(false);
    },
  );
});
