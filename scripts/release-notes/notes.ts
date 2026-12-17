// Prepares a GitHub Release from a version tag (ADR 0170): checks the tag against the app's version
// and takes the release notes from the tag's section of CHANGELOG.md. Pure: the caller reads the
// files and writes the notes.

/** Thrown when a tag cannot be released as it is. */
export class ReleaseError extends Error {
  override name = "ReleaseError";
}

/** A version tag such as `v0.1.0` or `v0.2.0-rc.1` (Semantic Versioning with a leading "v"). */
const TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

/** Returns the version of a release tag: `v0.1.0` → `0.1.0`. */
export function versionOfTag(tag: string): string {
  const version = TAG.exec(tag)?.[1];
  if (version === undefined) {
    throw new ReleaseError(
      `"${tag}" is not a release tag; expected "v" and a version such as v0.1.0.`,
    );
  }
  return version;
}

/** Whether the version is a pre-release such as `0.2.0-rc.1`. */
export function isPrerelease(version: string): boolean {
  return version.includes("-");
}

/**
 * Checks that the app is built with the tag's version. electron-builder names the installer and
 * the AppImage after the version in apps/desktop/package.json, and the game shows it.
 */
export function checkAppVersion(version: string, appVersion: string): void {
  if (appVersion !== version) {
    throw new ReleaseError(
      `The tag is version ${version}, but apps/desktop/package.json has version ${appVersion}. Set the version and tag again.`,
    );
  }
}

/**
 * Returns the notes of a version: the text of its section in the changelog, from the heading
 * `## [<version>]` (with or without a date after it) to the next heading of the same level.
 */
export function releaseNotes(changelog: string, version: string): string {
  const lines = changelog.replace(/\r\n?/g, "\n").split("\n");
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start === -1) {
    throw new ReleaseError(`CHANGELOG.md has no section "## [${version}]".`);
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  const notes = (end === -1 ? rest : rest.slice(0, end))
    .filter((line) => !/^\[[^\]]+\]:\s/.test(line))
    .join("\n")
    .trim();
  if (notes === "") {
    throw new ReleaseError(`The section "## [${version}]" of CHANGELOG.md is empty.`);
  }
  return `${notes}\n`;
}
