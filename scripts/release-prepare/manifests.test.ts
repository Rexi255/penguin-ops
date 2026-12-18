import { describe, expect, test } from "vitest";

import { ReleaseError } from "../release-notes/notes.ts";
import {
  manifestName,
  manifestVersion,
  setLockVersions,
  setManifestVersion,
  type VersionChange,
  workspacesOf,
} from "./manifests.ts";

const change: VersionChange = {
  previousVersion: "0.1.0",
  version: "0.2.0",
  workspaceNames: new Set(["@example/a", "@example/b"]),
};

/** A package.json as npm and Prettier write it. */
function manifest(version: string, dependencies: Record<string, string> = {}): string {
  return `${JSON.stringify(
    {
      name: "@example/b",
      version,
      private: true,
      dependencies: { other: "1.0.0", ...dependencies },
      devDependencies: { tool: "2.0.0" },
    },
    null,
    2,
  )}\n`;
}

function changedLines(before: string, after: string): string[] {
  const beforeLines = before.split("\n");
  const afterLines = after.split("\n");
  expect(afterLines).toHaveLength(beforeLines.length);
  return afterLines.filter((line, index) => line !== beforeLines[index]);
}

const lock = `${JSON.stringify(
  {
    name: "example",
    version: "0.1.0",
    lockfileVersion: 3,
    requires: true,
    packages: {
      "": { name: "example", version: "0.1.0", workspaces: ["apps/a", "apps/b"] },
      "apps/a": { name: "@example/a", version: "0.1.0", devDependencies: { tool: "2.0.0" } },
      "apps/b": {
        name: "@example/b",
        version: "0.1.0",
        dependencies: { "@example/a": "0.1.0", other: "1.0.0" },
      },
      "node_modules/@example/a": { resolved: "apps/a", link: true },
      "node_modules/@example/b": { resolved: "apps/b", link: true },
      "node_modules/other": { version: "1.0.0" },
    },
  },
  null,
  2,
)}\n`;

describe("reading manifests", () => {
  test("reads the version, the name and the workspaces", () => {
    expect(manifestVersion(manifest("0.1.0"), "package.json")).toBe("0.1.0");
    expect(manifestName(manifest("0.1.0"), "package.json")).toBe("@example/b");
    expect(workspacesOf('{ "workspaces": ["apps/a", "packages/b"] }')).toEqual([
      "apps/a",
      "packages/b",
    ]);
  });

  test("refuses a manifest without a version, a name or workspaces", () => {
    expect(() => manifestVersion('{ "name": "x" }', "apps/a/package.json")).toThrow(
      "apps/a/package.json has no version.",
    );
    expect(() => manifestName('{ "version": "1.0.0" }', "apps/a/package.json")).toThrow(
      "apps/a/package.json has no name.",
    );
    expect(() => manifestVersion("[]", "package.json")).toThrow(
      "package.json is not a JSON object.",
    );
    expect(() => workspacesOf('{ "workspaces": "apps/*" }')).toThrow(
      "package.json has no list of workspaces.",
    );
    expect(() => workspacesOf('{ "workspaces": [1] }')).toThrow(ReleaseError);
  });
});

describe("setManifestVersion", () => {
  test("changes only the top-level version line", () => {
    const text = manifest("0.1.0");
    expect(changedLines(text, setManifestVersion(text, "package.json", change))).toEqual([
      '  "version": "0.2.0",',
    ]);
  });

  test("moves a dependency on another workspace to the new version", () => {
    const text = manifest("0.1.0", { "@example/a": "0.1.0" });
    expect(changedLines(text, setManifestVersion(text, "apps/b/package.json", change))).toEqual([
      '  "version": "0.2.0",',
      '    "@example/a": "0.2.0"',
    ]);
  });

  test("leaves a nested version and other packages with the same version alone", () => {
    const text = `${JSON.stringify(
      {
        name: "@example/b",
        version: "0.1.0",
        dependencies: { unrelated: "0.1.0" },
        overrides: { thing: { version: "0.1.0" } },
      },
      null,
      2,
    )}\n`;
    expect(changedLines(text, setManifestVersion(text, "package.json", change))).toEqual([
      '  "version": "0.2.0",',
    ]);
  });

  test("refuses a manifest without exactly one top-level version line", () => {
    expect(() => setManifestVersion('{ "version": "0.1.0" }', "a/package.json", change)).toThrow(
      'a/package.json has 0 top-level "version" lines; expected exactly one.',
    );
    expect(() =>
      setManifestVersion(`${manifest("0.1.0")}  "version": "x"\n`, "package.json", change),
    ).toThrow('package.json has 2 top-level "version" lines');
  });

  test("refuses a dependency on a workspace with another range", () => {
    expect(() =>
      setManifestVersion(
        manifest("0.1.0", { "@example/a": "^0.1.0" }),
        "apps/b/package.json",
        change,
      ),
    ).toThrow(
      "apps/b/package.json asks for @example/a ^0.1.0; workspaces depend on each other with the exact version 0.1.0.",
    );
  });

  test("refuses a dependency line it cannot find in the text", () => {
    const text =
      '{\n  "name": "@example/b",\n  "version": "0.1.0",\n  "dependencies": { "@example/a": "0.1.0" }\n}\n';
    expect(() => setManifestVersion(text, "apps/b/package.json", change)).toThrow(
      "apps/b/package.json names @example/a in 0 dependency lines with four spaces; expected 1.",
    );
  });
});

describe("setLockVersions", () => {
  test("sets the versions of the root, the workspaces and their dependencies on each other", () => {
    const updated: unknown = JSON.parse(setLockVersions(lock, ["apps/a", "apps/b"], change));
    expect(updated).toMatchObject({
      version: "0.2.0",
      packages: {
        "": { version: "0.2.0" },
        "apps/a": { version: "0.2.0", devDependencies: { tool: "2.0.0" } },
        "apps/b": { version: "0.2.0", dependencies: { "@example/a": "0.2.0", other: "1.0.0" } },
        "node_modules/@example/a": { resolved: "apps/a", link: true },
        "node_modules/other": { version: "1.0.0" },
      },
    });
  });

  test("changes only the version lines", () => {
    expect(changedLines(lock, setLockVersions(lock, ["apps/a", "apps/b"], change))).toEqual([
      '  "version": "0.2.0",',
      '      "version": "0.2.0",',
      '      "version": "0.2.0",',
      '      "version": "0.2.0",',
      '        "@example/a": "0.2.0",',
    ]);
  });

  test("refuses a dependency on a workspace with another range", () => {
    const other = lock.replace('"@example/a": "0.1.0"', '"@example/a": "*"');
    expect(() => setLockVersions(other, ["apps/a", "apps/b"], change)).toThrow(
      "package-lock.json's entry for apps/b asks for @example/a *;",
    );
  });

  test("refuses a lockfile without the workspace", () => {
    expect(() => setLockVersions(lock, ["apps/c"], change)).toThrow(
      "package-lock.json has no entry for apps/c; run npm install first.",
    );
    expect(() => setLockVersions('{ "packages": {} }', [], change)).toThrow(
      "package-lock.json has no entry for the root package; run npm install first.",
    );
    expect(() => setLockVersions("{}", [], change)).toThrow("package-lock.json has no packages.");
  });
});
