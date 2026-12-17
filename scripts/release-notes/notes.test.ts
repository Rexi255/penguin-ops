import { describe, expect, test } from "vitest";

import {
  checkAppVersion,
  isPrerelease,
  releaseNotes,
  ReleaseError,
  versionOfTag,
} from "./notes.ts";

describe("versionOfTag", () => {
  test.each([
    ["v0.1.0", "0.1.0"],
    ["v1.12.3", "1.12.3"],
    ["v0.2.0-rc.1", "0.2.0-rc.1"],
  ])("reads the version of %s", (tag, version) => {
    expect(versionOfTag(tag)).toBe(version);
  });

  test.each(["0.1.0", "v0.1", "v0.1.0.1", "release-0.1.0", "v0.1.0 ", "", "refs/tags/v0.1.0"])(
    "refuses %j",
    (tag) => {
      expect(() => versionOfTag(tag)).toThrow(ReleaseError);
      expect(() => versionOfTag(tag)).toThrow("is not a release tag");
    },
  );
});

describe("isPrerelease", () => {
  test("tells pre-releases from releases", () => {
    expect(isPrerelease("0.2.0-rc.1")).toBe(true);
    expect(isPrerelease("0.1.0")).toBe(false);
  });
});

describe("checkAppVersion", () => {
  test("accepts the tag's version", () => {
    expect(() => {
      checkAppVersion("0.1.0", "0.1.0");
    }).not.toThrow();
  });

  test("refuses another version and names both", () => {
    expect(() => {
      checkAppVersion("0.1.0", "0.0.0");
    }).toThrow(
      "The tag is version 0.1.0, but apps/desktop/package.json has version 0.0.0. Set the version and tag again.",
    );
  });
});

describe("releaseNotes", () => {
  const changelog = [
    "# Changelog",
    "",
    "Intro text.",
    "",
    "## [Unreleased]",
    "",
    "### Added",
    "",
    "- Something new.",
    "",
    "## [0.2.0] - 2027-03-01",
    "",
    "### Added",
    "",
    "- Chapter 3.",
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
    "[0.2.0]: https://github.com/rexi255/penguin-ops/releases/tag/v0.2.0",
    "[0.1.0]: https://github.com/rexi255/penguin-ops/releases/tag/v0.1.0",
    "",
  ].join("\r\n");

  test("takes the version's section up to the next version", () => {
    expect(releaseNotes(changelog, "0.2.0")).toBe(
      "### Added\n\n- Chapter 3.\n\n### Fixed\n\n- A typo.\n",
    );
  });

  test("takes the last section without the link references below it", () => {
    expect(releaseNotes(changelog, "0.1.0")).toBe("### Added\n\n- The first three chapters.\n");
  });

  test("accepts a heading without a date", () => {
    expect(releaseNotes("## [0.3.0]\n\n- Text.\n", "0.3.0")).toBe("- Text.\n");
  });

  test("does not take a version that only starts the same", () => {
    expect(() => releaseNotes("## [0.1.0-rc.1]\n\n- Text.\n", "0.1.0")).toThrow(
      'CHANGELOG.md has no section "## [0.1.0]".',
    );
  });

  test("refuses a missing section", () => {
    expect(() => releaseNotes(changelog, "0.3.0")).toThrow(ReleaseError);
    expect(() => releaseNotes(changelog, "0.3.0")).toThrow(
      'CHANGELOG.md has no section "## [0.3.0]".',
    );
  });

  test("refuses an empty section", () => {
    expect(() => releaseNotes("## [0.4.0]\n\n## [0.3.0]\n\n- Text.\n", "0.4.0")).toThrow(
      'The section "## [0.4.0]" of CHANGELOG.md is empty.',
    );
  });
});
