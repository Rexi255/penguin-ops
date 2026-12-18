// Plans the files of a release commit (ADR 0177): the new version in every package manifest and
// the lockfile, and the changelog section of the release. Pure: the caller reads and writes the
// files, so nothing is written unless every check passed.

import { ReleaseError } from "../release-notes/notes.ts";
import { releaseChangelog } from "./changelog.ts";
import {
  manifestName,
  manifestVersion,
  setLockVersions,
  setManifestVersion,
  type VersionChange,
  workspacesOf,
} from "./manifests.ts";
import { compareVersions, parseVersion } from "./version.ts";

export const ROOT_MANIFEST = "package.json";
export const LOCKFILE = "package-lock.json";
export const CHANGELOG = "CHANGELOG.md";

/** A text file of the repository, its path with forward slashes. */
export interface RepositoryFile {
  readonly path: string;
  readonly text: string;
}

export interface ReleaseInput {
  readonly version: string;
  /** The release date, `YYYY-MM-DD`. */
  readonly date: string;
  /** Reads a file of the repository by its path with forward slashes. */
  readonly read: (path: string) => string;
}

export interface ReleasePlan {
  readonly previousVersion: string;
  readonly version: string;
  /** Every file to write, with its new text. */
  readonly files: readonly RepositoryFile[];
}

/** The package.json of the root and of every workspace, the root first. */
export function manifestPaths(rootManifest: string): string[] {
  return [ROOT_MANIFEST, ...workspacesOf(rootManifest).map((folder) => `${folder}/package.json`)];
}

export function planRelease(input: ReleaseInput): ReleasePlan {
  const version = parseVersion(input.version);
  const rootManifest = input.read(ROOT_MANIFEST);
  const manifests = manifestPaths(rootManifest).map((path) => {
    const text = input.read(path);
    return { path, text, version: manifestVersion(text, path) };
  });
  const previousVersion = manifestVersion(rootManifest, ROOT_MANIFEST);
  const different = manifests.filter((file) => file.version !== previousVersion);
  if (different.length > 0) {
    throw new ReleaseError(
      `The packages do not share one version: ${ROOT_MANIFEST} has ${previousVersion}, but ${different
        .map((file) => `${file.path} has ${file.version}`)
        .join(", ")}.`,
    );
  }
  if (compareVersions(version, previousVersion) <= 0) {
    throw new ReleaseError(
      `Version ${version} is not newer than the current version ${previousVersion}.`,
    );
  }
  const change: VersionChange = {
    previousVersion,
    version,
    workspaceNames: new Set(
      // The workspaces, without the root package, which no workspace depends on.
      manifests.slice(1).map((file) => manifestName(file.text, file.path)),
    ),
  };
  return {
    previousVersion,
    version,
    files: [
      ...manifests.map((file) => ({
        path: file.path,
        text: setManifestVersion(file.text, file.path, change),
      })),
      {
        path: LOCKFILE,
        text: setLockVersions(input.read(LOCKFILE), workspacesOf(rootManifest), change),
      },
      { path: CHANGELOG, text: releaseChangelog(input.read(CHANGELOG), version, input.date) },
    ],
  };
}
