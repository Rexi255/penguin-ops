// Builds the third-party notices that ship with the app (ADR 0169): the name, version, license and
// full license text of every npm package that Vite bundles into it. Pure: the caller reads the
// lockfile and the license files and writes the result.
import { readLockedPackages } from "../license-check/lockfile.ts";

/** A package whose code ships inside the app, with the folder that holds it. */
export interface ShippedPackage {
  readonly name: string;
  readonly version: string;
  readonly license: string;
  /** The key in the lockfile, for example "node_modules/react"; also its folder below the root. */
  readonly path: string;
}

/** A shipped package together with the text of its license file. */
export interface PackageNotice extends ShippedPackage {
  readonly licenseFile: string;
  readonly licenseText: string;
}

/** Thrown when a shipped package lacks something the notices need. */
export class NoticesError extends Error {
  override name = "NoticesError";
}

/**
 * Returns the packages whose code can end up in the app, sorted by name and version, each
 * name and version once.
 *
 * electron-vite bundles every runtime dependency of the workspaces into out/, so the shipped
 * packages are exactly the ones npm does not mark as development-only (ADR 0032). Electron itself
 * is a development dependency: electron-builder adds its license and Chromium's notices on its
 * own.
 */
export function shippedPackages(lockfileText: string): ShippedPackage[] {
  const byKey = new Map<string, ShippedPackage>();
  for (const item of readLockedPackages(lockfileText)) {
    if (item.scope !== "runtime") {
      continue;
    }
    const license = item.license?.trim();
    if (license === undefined || license === "") {
      throw new NoticesError(`${item.name}@${item.version} declares no license.`);
    }
    const key = `${item.name}@${item.version}`;
    if (!byKey.has(key)) {
      byKey.set(key, { name: item.name, version: item.version, license, path: item.path });
    }
  }
  return [...byKey.values()].sort(
    (a, b) => compareText(a.name, b.name) || compareText(a.version, b.version),
  );
}

/** Compares by UTF-16 code units, so the order is the same on every machine and locale. */
function compareText(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

/** A license file name: LICENSE, LICENCE or COPYING, with an optional suffix and extension. */
const LICENSE_FILE = /^(?:licen[cs]e|copying)(?:-[\w-]+)?(?:\.(?:md|txt|markdown))?$/i;

/**
 * Picks the license file among the names of a package folder's files: `LICENSE`, `LICENCE` or
 * `COPYING`, with or without an extension such as `.md` or `.txt`. When there are several, the
 * shortest name wins (`LICENSE` before `LICENSE-MIT.txt`), then the alphabetical order.
 * Returns `undefined` when the folder has none.
 */
export function findLicenseFile(fileNames: readonly string[]): string | undefined {
  return fileNames
    .filter((name) => LICENSE_FILE.test(name))
    .sort((a, b) => a.length - b.length || compareText(a, b))[0];
}

/** Line endings in LF and no trailing white space at line ends or at the end. */
function normalise(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}

const RULE = "=".repeat(78);

/** Formats the notices as one plain text file. */
export function formatNotices(notices: readonly PackageNotice[]): string {
  const header = [
    "PenguinOps - third-party notices",
    "",
    "PenguinOps is licensed under the MIT License. It contains the following open source",
    "packages, each under its own license, reproduced below.",
    "",
    "Electron, Chromium and their components are listed in LICENSE.electron.txt and",
    "LICENSES.chromium.html in the installation folder. The licenses of the fonts are in",
    "licenses/fonts/ next to this file.",
    "",
    ...notices.map((notice) => `- ${notice.name} ${notice.version} (${notice.license})`),
  ];
  const sections = notices.map((notice) =>
    [
      RULE,
      `${notice.name} ${notice.version}`,
      `License: ${notice.license}`,
      RULE,
      "",
      normalise(notice.licenseText),
    ].join("\n"),
  );
  return `${[header.join("\n"), ...sections].join("\n\n")}\n`;
}
