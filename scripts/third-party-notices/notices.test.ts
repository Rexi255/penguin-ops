import { describe, expect, test } from "vitest";

import {
  findLicenseFile,
  formatNotices,
  NoticesError,
  shippedPackages,
  type PackageNotice,
} from "./notices.ts";

function lockfile(packages: Record<string, unknown>): string {
  return JSON.stringify({ name: "root", lockfileVersion: 3, packages });
}

describe("shippedPackages", () => {
  test("keeps only the runtime packages, sorted by name and version, each once", () => {
    const text = lockfile({
      "": { name: "root", license: "MIT" },
      "packages/ui": { name: "@penguin-ops/ui", license: "MIT" },
      "node_modules/@penguin-ops/ui": { resolved: "apps/ui", link: true },
      "node_modules/zod": { version: "4.0.0", license: "MIT" },
      "node_modules/react": { version: "19.0.0", license: "MIT" },
      "node_modules/vite": { version: "8.0.0", license: "MIT", dev: true },
      "node_modules/electron": { version: "45.0.0", license: "MIT", dev: true },
      "node_modules/a/node_modules/yaml": { version: "2.0.0", license: "ISC" },
      "node_modules/b/node_modules/yaml": { version: "2.0.0", license: "ISC" },
      "node_modules/yaml": { version: "1.0.0", license: "ISC" },
      "node_modules/@formatjs/fast-memoize": { version: "3.0.0", license: " MIT " },
    });

    expect(shippedPackages(text)).toEqual([
      {
        name: "@formatjs/fast-memoize",
        version: "3.0.0",
        license: "MIT",
        path: "node_modules/@formatjs/fast-memoize",
      },
      { name: "react", version: "19.0.0", license: "MIT", path: "node_modules/react" },
      { name: "yaml", version: "1.0.0", license: "ISC", path: "node_modules/yaml" },
      { name: "yaml", version: "2.0.0", license: "ISC", path: "node_modules/a/node_modules/yaml" },
      { name: "zod", version: "4.0.0", license: "MIT", path: "node_modules/zod" },
    ]);
  });

  test("fails for a shipped package without a declared license", () => {
    const text = lockfile({ "node_modules/anon": { version: "1.0.0", license: "  " } });
    expect(() => shippedPackages(text)).toThrow(NoticesError);
    expect(() => shippedPackages(text)).toThrow("anon@1.0.0 declares no license.");
  });

  test("ignores a development package without a declared license", () => {
    const text = lockfile({ "node_modules/tool": { version: "1.0.0", dev: true } });
    expect(shippedPackages(text)).toEqual([]);
  });

  test("passes on errors of the lockfile itself", () => {
    expect(() => shippedPackages("not json")).toThrow("not valid JSON");
  });
});

describe("findLicenseFile", () => {
  test.each([
    [["package.json", "LICENSE", "README.md"], "LICENSE"],
    [["index.js", "LICENSE.md"], "LICENSE.md"],
    [["license.txt"], "license.txt"],
    [["LICENCE"], "LICENCE"],
    [["COPYING"], "COPYING"],
    [["LICENSE-MIT.txt", "LICENSE"], "LICENSE"],
    [["LICENSE.txt", "LICENSE.md"], "LICENSE.md"],
    [["LICENSE-MIT", "LICENSE-APACHE"], "LICENSE-MIT"],
  ])("finds the license file among %j", (names, expected) => {
    expect(findLicenseFile(names)).toBe(expected);
  });

  test("finds none where the folder has no license file", () => {
    expect(findLicenseFile(["package.json", "licensed.js", "README.md", "LICENSE.js"])).toBe(
      undefined,
    );
    expect(findLicenseFile([])).toBe(undefined);
  });
});

describe("formatNotices", () => {
  const notices: PackageNotice[] = [
    {
      name: "react",
      version: "19.0.0",
      license: "MIT",
      path: "node_modules/react",
      licenseFile: "LICENSE",
      licenseText: "MIT License\r\n\r\nCopyright (c) Meta   \r\n\r\n",
    },
    {
      name: "yaml",
      version: "2.0.0",
      license: "ISC",
      path: "node_modules/yaml",
      licenseFile: "LICENSE",
      licenseText: "\nCopyright Eemeli Aro\n",
    },
  ];

  test("lists every package and reproduces its license text with LF line endings", () => {
    const text = formatNotices(notices);
    expect(text).toContain("- react 19.0.0 (MIT)\n- yaml 2.0.0 (ISC)\n");
    expect(text).toContain(
      `${"=".repeat(78)}\nreact 19.0.0\nLicense: MIT\n${"=".repeat(78)}\n\nMIT License\n\nCopyright (c) Meta\n\n`,
    );
    expect(text).toContain("yaml 2.0.0\nLicense: ISC");
    expect(text.endsWith("\n\nCopyright Eemeli Aro\n")).toBe(true);
    expect(text).not.toContain("\r");
  });

  test("names where Electron's and the fonts' licenses are", () => {
    const text = formatNotices([]);
    expect(text.startsWith("PenguinOps - third-party notices\n")).toBe(true);
    expect(text).toContain("LICENSE.electron.txt");
    expect(text).toContain("LICENSES.chromium.html");
    expect(text).toContain("licenses/fonts/");
  });
});
