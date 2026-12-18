import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import { manifestVersion } from "./manifests.ts";
import { manifestPaths, planRelease } from "./plan.ts";

const root = join(import.meta.dirname, "..", "..");

function readRepository(path: string): string {
  return readFileSync(join(root, ...path.split("/")), "utf8");
}

function manifest(name: string, version: string, extra: Record<string, unknown> = {}): string {
  return `${JSON.stringify({ name, version, private: true, ...extra }, null, 2)}\n`;
}

const lock = `${JSON.stringify(
  {
    name: "example",
    version: "0.1.0",
    lockfileVersion: 3,
    requires: true,
    packages: {
      "": { name: "example", version: "0.1.0", workspaces: ["apps/a", "apps/b"] },
      "apps/a": { name: "@example/a", version: "0.1.0" },
      "apps/b": { name: "@example/b", version: "0.1.0", dependencies: { "@example/a": "0.1.0" } },
      "node_modules/@example/a": { resolved: "apps/a", link: true },
      "node_modules/@example/b": { resolved: "apps/b", link: true },
      "node_modules/other": { version: "1.0.0" },
    },
  },
  null,
  2,
)}\n`;

describe("planRelease", () => {
  const files: Record<string, string> = {
    "package.json": manifest("example", "0.1.0", { workspaces: ["apps/a", "apps/b"] }),
    "apps/a/package.json": manifest("@example/a", "0.1.0"),
    "apps/b/package.json": manifest("@example/b", "0.1.0", {
      dependencies: { "@example/a": "0.1.0" },
    }),
    "package-lock.json": lock,
    "CHANGELOG.md":
      "# Changelog\n\n## [Unreleased]\n\n- New.\n\n## [0.1.0] - 2027-01-15\n\n- Old.\n",
  };

  function read(overrides: Record<string, string> = {}): (path: string) => string {
    return (path) => {
      const text = overrides[path] ?? files[path];
      if (text === undefined) {
        throw new Error(`No file ${path}`);
      }
      return text;
    };
  }

  test("plans every manifest, the lockfile and the changelog", () => {
    const plan = planRelease({ version: "0.2.0", date: "2027-03-01", read: read() });
    expect(plan.previousVersion).toBe("0.1.0");
    expect(plan.version).toBe("0.2.0");
    expect(plan.files.map((file) => file.path)).toEqual([
      "package.json",
      "apps/a/package.json",
      "apps/b/package.json",
      "package-lock.json",
      "CHANGELOG.md",
    ]);
    for (const file of plan.files.filter((entry) => entry.path.endsWith("package.json"))) {
      expect(manifestVersion(file.text, file.path)).toBe("0.2.0");
    }
    expect(plan.files[2]?.text).toContain('"@example/a": "0.2.0"');
    expect(plan.files[3]?.text).toContain('"@example/a": "0.2.0"');
    expect(plan.files.at(-1)?.text).toContain(
      "## [Unreleased]\n\n## [0.2.0] - 2027-03-01\n\n- New.\n",
    );
  });

  test("accepts a pre-release and its release after it", () => {
    expect(planRelease({ version: "0.2.0-rc.1", date: "2027-03-01", read: read() }).version).toBe(
      "0.2.0-rc.1",
    );
  });

  test("refuses a version that is not newer", () => {
    for (const version of ["0.1.0", "0.0.9", "0.1.0-rc.1"]) {
      expect(() => planRelease({ version, date: "2027-03-01", read: read() })).toThrow(
        `Version ${version} is not newer than the current version 0.1.0.`,
      );
    }
  });

  test("refuses a version that is not a version", () => {
    expect(() => planRelease({ version: "v0.2.0", date: "2027-03-01", read: read() })).toThrow(
      '"v0.2.0" is not a version',
    );
  });

  test("refuses packages that do not share one version", () => {
    expect(() =>
      planRelease({
        version: "0.2.0",
        date: "2027-03-01",
        read: read({ "apps/a/package.json": manifest("@example/a", "0.0.5") }),
      }),
    ).toThrow(
      "The packages do not share one version: package.json has 0.1.0, but apps/a/package.json has 0.0.5.",
    );
  });

  test("refuses a changelog with nothing to release", () => {
    expect(() =>
      planRelease({
        version: "0.2.0",
        date: "2027-03-01",
        read: read({ "CHANGELOG.md": "## [Unreleased]\n\n## [0.1.0]\n\n- Old.\n" }),
      }),
    ).toThrow("there is nothing to release");
  });

  test("works on the repository's manifests and lockfile", () => {
    const rootManifest = readRepository("package.json");
    const current = manifestVersion(rootManifest, "package.json");
    const next = "99.0.0";
    // Right after a release the real changelog has nothing to release, so it is replaced here.
    const plan = planRelease({
      version: next,
      date: "2027-01-15",
      read: (path) =>
        path === "CHANGELOG.md" ? "## [Unreleased]\n\n- New.\n" : readRepository(path),
    });
    expect(plan.previousVersion).toBe(current);
    expect(plan.files.map((file) => file.path)).toEqual([
      ...manifestPaths(rootManifest),
      "package-lock.json",
      "CHANGELOG.md",
    ]);
    expect(plan.files.map((file) => file.path)).toContain("apps/desktop/package.json");
    // Every manifest and the lockfile change only in their version lines.
    for (const file of plan.files.filter((entry) => entry.path !== "CHANGELOG.md")) {
      const before = readRepository(file.path).split("\n");
      const after = file.text.split("\n");
      expect(after).toHaveLength(before.length);
      const changed = after.filter((line, index) => line !== before[index]);
      expect(changed.length).toBeGreaterThan(0);
      for (const line of changed) {
        expect(line).toMatch(
          new RegExp(`^ +"(?:version|@penguin-ops/[a-z]+)": "${next.replaceAll(".", "\\.")}",?$`),
        );
      }
    }
  });
});
