// `node scripts/release-notes.ts <tag> <output file>` (ADR 0170): checks that the tag, for example
// v0.1.0, matches the version in apps/desktop/package.json and writes the tag's section of
// CHANGELOG.md to the output file. The release workflow runs it before it builds anything. In
// GitHub Actions it also writes `version` and `prerelease` to the step's outputs. Exits with code 1
// when the tag cannot be released.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import {
  checkAppVersion,
  isPrerelease,
  releaseNotes,
  ReleaseError,
  versionOfTag,
} from "./release-notes/notes.ts";

const root = join(import.meta.dirname, "..");

function appVersion(): string {
  const manifest: unknown = JSON.parse(
    readFileSync(join(root, "apps", "desktop", "package.json"), "utf8"),
  );
  if (
    typeof manifest !== "object" ||
    manifest === null ||
    !("version" in manifest) ||
    typeof manifest.version !== "string"
  ) {
    throw new ReleaseError("apps/desktop/package.json has no version.");
  }
  return manifest.version;
}

try {
  const [tag, target, ...rest] = process.argv.slice(2);
  if (tag === undefined || target === undefined || rest.length > 0) {
    throw new ReleaseError("usage: node scripts/release-notes.ts <tag> <output file>");
  }
  const version = versionOfTag(tag);
  checkAppVersion(version, appVersion());
  const notes = releaseNotes(readFileSync(join(root, "CHANGELOG.md"), "utf8"), version);
  writeFileSync(resolve(target), notes);
  const githubOutput = process.env["GITHUB_OUTPUT"];
  if (githubOutput !== undefined && githubOutput !== "") {
    appendFileSync(
      githubOutput,
      `version=${version}\nprerelease=${String(isPrerelease(version))}\n`,
    );
  }
  console.log(`Release notes of ${version} written to ${resolve(target)}.`);
} catch (error) {
  console.error(
    `The tag cannot be released: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}
