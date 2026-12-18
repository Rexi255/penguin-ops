// Sets the version in the package manifests and the lockfile (ADR 0177). Pure: the caller reads
// and writes the files.
//
// The workspaces depend on each other with the exact version (`"@penguin-ops/ui": "0.0.0"`), so a
// new version also moves those dependencies; otherwise `npm ci` would look for the old version in
// the registry.

import { ReleaseError } from "../release-notes/notes.ts";

/** The sections of a manifest that can name another workspace. */
const DEPENDENCY_SECTIONS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;

/** A top-level `"version"` line of a package.json written by npm or Prettier (two spaces). */
const TOP_LEVEL_VERSION = /^ {2}"version": "([^"\n]*)"/gm;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseObject(text: string, path: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) {
    throw new ReleaseError(`${path} is not a JSON object.`);
  }
  return parsed;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Returns the version of a package.json. */
export function manifestVersion(text: string, path: string): string {
  const version = parseObject(text, path)["version"];
  if (typeof version !== "string") {
    throw new ReleaseError(`${path} has no version.`);
  }
  return version;
}

/** Returns the package name of a package.json. */
export function manifestName(text: string, path: string): string {
  const name = parseObject(text, path)["name"];
  if (typeof name !== "string") {
    throw new ReleaseError(`${path} has no name.`);
  }
  return name;
}

/** Returns the workspace folders of the root package.json, such as `apps/desktop`. */
export function workspacesOf(text: string): string[] {
  const workspaces = parseObject(text, "package.json")["workspaces"];
  if (!Array.isArray(workspaces) || !workspaces.every((entry) => typeof entry === "string")) {
    throw new ReleaseError("package.json has no list of workspaces.");
  }
  return workspaces;
}

/**
 * Returns the names of the workspace packages that a manifest or lockfile entry depends on, after
 * checking that each one asks for exactly the previous version.
 */
function workspaceDependencies(
  entry: Record<string, unknown>,
  where: string,
  workspaceNames: ReadonlySet<string>,
  previousVersion: string,
): string[] {
  const names: string[] = [];
  for (const section of DEPENDENCY_SECTIONS) {
    const dependencies = entry[section];
    if (!isRecord(dependencies)) {
      continue;
    }
    for (const [name, range] of Object.entries(dependencies)) {
      if (!workspaceNames.has(name)) {
        continue;
      }
      if (range !== previousVersion) {
        throw new ReleaseError(
          `${where} asks for ${name} ${String(range)}; workspaces depend on each other with the exact version ${previousVersion}.`,
        );
      }
      names.push(name);
    }
  }
  return names;
}

export interface VersionChange {
  readonly previousVersion: string;
  readonly version: string;
  /** The package names of all workspaces. */
  readonly workspaceNames: ReadonlySet<string>;
}

/**
 * Replaces the version of a package.json and its dependencies on other workspaces, and keeps
 * everything else byte for byte. Throws if the file has not exactly one top-level `"version"`
 * line, or a dependency on a workspace asks for another version than the previous one.
 */
export function setManifestVersion(text: string, path: string, change: VersionChange): string {
  const count = [...text.matchAll(TOP_LEVEL_VERSION)].length;
  if (count !== 1) {
    throw new ReleaseError(
      `${path} has ${String(count)} top-level "version" lines; expected exactly one.`,
    );
  }
  let result = text.replace(TOP_LEVEL_VERSION, `  "version": "${change.version}"`);
  const dependencies = workspaceDependencies(
    parseObject(text, path),
    path,
    change.workspaceNames,
    change.previousVersion,
  );
  for (const name of new Set(dependencies)) {
    const line = new RegExp(
      `^( {4}"${escapeRegExp(name)}": )"${escapeRegExp(change.previousVersion)}"`,
      "gm",
    );
    const lines = [...result.matchAll(line)].length;
    const expected = dependencies.filter((dependency) => dependency === name).length;
    if (lines !== expected) {
      throw new ReleaseError(
        `${path} names ${name} in ${String(lines)} dependency lines with four spaces; expected ${String(expected)}.`,
      );
    }
    result = result.replace(line, `$1"${change.version}"`);
  }
  return result;
}

/**
 * Sets the version of the root package and of every workspace in package-lock.json, and their
 * dependencies on each other, as `npm install` would after the manifests changed. npm writes the
 * lockfile as JSON with two spaces and a final line break, so writing it the same way changes
 * only the version lines.
 */
export function setLockVersions(
  text: string,
  workspaces: readonly string[],
  change: VersionChange,
): string {
  const lock = parseObject(text, "package-lock.json");
  const packages = lock["packages"];
  if (!isRecord(packages)) {
    throw new ReleaseError("package-lock.json has no packages.");
  }
  lock["version"] = change.version;
  for (const key of ["", ...workspaces]) {
    const entry = packages[key];
    const where = `package-lock.json's entry for ${key === "" ? "the root package" : key}`;
    if (!isRecord(entry)) {
      throw new ReleaseError(
        `package-lock.json has no entry for ${key === "" ? "the root package" : key}; run npm install first.`,
      );
    }
    entry["version"] = change.version;
    workspaceDependencies(entry, where, change.workspaceNames, change.previousVersion);
    for (const section of DEPENDENCY_SECTIONS) {
      const dependencies = entry[section];
      if (!isRecord(dependencies)) {
        continue;
      }
      for (const name of Object.keys(dependencies)) {
        if (change.workspaceNames.has(name)) {
          dependencies[name] = change.version;
        }
      }
    }
  }
  return `${JSON.stringify(lock, null, 2)}\n`;
}
