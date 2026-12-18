// Turns the "Unreleased" section of CHANGELOG.md into the section of a release (ADR 0177). Pure.

import { ReleaseError } from "../release-notes/notes.ts";

const UNRELEASED = "## [Unreleased]";

/** Whether the text is a real calendar date written as `YYYY-MM-DD`. */
export function isIsoDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match === null) {
    return false;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** Whether a line of the changelog is a list entry, such as `- Something new.`. */
function isEntry(line: string): boolean {
  return /^\s*[-*] \S/.test(line);
}

/**
 * Removes the `###` subsections without any entry, such as a "### Fixed" heading that nothing was
 * written under, and the blank lines at the start and end.
 */
function withoutEmptySubsections(lines: readonly string[]): string[] {
  const blocks: string[][] = [[]];
  for (const line of lines) {
    if (line.startsWith("### ")) {
      blocks.push([line]);
    } else {
      blocks[blocks.length - 1]?.push(line);
    }
  }
  const kept = blocks.filter((block, index) =>
    index === 0 ? block.some((line) => line.trim() !== "") : block.some(isEntry),
  );
  const result = kept.flat();
  while (result[0]?.trim() === "") {
    result.shift();
  }
  while (result.at(-1)?.trim() === "") {
    result.pop();
  }
  return result;
}

/**
 * Moves the entries under `## [Unreleased]` into a new section `## [<version>] - <date>` below it
 * and leaves `## [Unreleased]` empty for the next release. Returns the new changelog with LF line
 * endings. Throws a `ReleaseError` if there is no "Unreleased" section, if it has no entry, or if
 * the version already has a section.
 */
export function releaseChangelog(changelog: string, version: string, date: string): string {
  if (!isIsoDate(date)) {
    throw new ReleaseError(`"${date}" is not a date; expected YYYY-MM-DD.`);
  }
  const lines = changelog.replace(/\r\n?/g, "\n").split("\n");
  const start = lines.findIndex((line) => line.trimEnd() === UNRELEASED);
  if (start === -1) {
    throw new ReleaseError(`CHANGELOG.md has no section "${UNRELEASED}".`);
  }
  if (lines.some((line) => line.startsWith(`## [${version}]`))) {
    throw new ReleaseError(`CHANGELOG.md already has a section "## [${version}]".`);
  }
  const rest = lines.slice(start + 1);
  const next = rest.findIndex((line) => line.startsWith("## "));
  const section = next === -1 ? rest : rest.slice(0, next);
  const after = next === -1 ? [] : rest.slice(next);
  if (!section.some(isEntry)) {
    throw new ReleaseError(
      `The section "${UNRELEASED}" of CHANGELOG.md has no entry; there is nothing to release.`,
    );
  }
  const body = withoutEmptySubsections(section);
  const result = [
    ...lines.slice(0, start),
    UNRELEASED,
    "",
    `## [${version}] - ${date}`,
    "",
    ...body,
    ...(after.length > 0 ? ["", ...after] : []),
  ];
  while (result.at(-1) === "") {
    result.pop();
  }
  return `${result.join("\n")}\n`;
}
