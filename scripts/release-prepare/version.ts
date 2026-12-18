// Versions of PenguinOps releases (ADR 0177): Semantic Versioning 2.0.0 without build metadata,
// such as `0.1.0` or `0.2.0-rc.1`. Pure.

import { ReleaseError } from "../release-notes/notes.ts";

/** A numeric identifier: no leading zeros (SemVer 2.0.0, §2 and §9). */
const NUMBER = "(?:0|[1-9]\\d*)";

/** A pre-release identifier: a number without leading zeros, or letters, digits and hyphens. */
const IDENTIFIER = `(?:${NUMBER}|\\d*[A-Za-z-][0-9A-Za-z-]*)`;

const VERSION = new RegExp(
  `^${NUMBER}\\.${NUMBER}\\.${NUMBER}(?:-${IDENTIFIER}(?:\\.${IDENTIFIER})*)?$`,
);

/** Returns the version unchanged if it is a release version; throws a `ReleaseError` otherwise. */
export function parseVersion(text: string): string {
  if (!VERSION.test(text)) {
    throw new ReleaseError(
      `"${text}" is not a version; expected a version such as 0.1.0 or 0.2.0-rc.1, without "v".`,
    );
  }
  return text;
}

function compareIdentifiers(a: string, b: string): number {
  const aNumeric = /^\d+$/.test(a);
  const bNumeric = /^\d+$/.test(b);
  if (aNumeric && bNumeric) {
    return Math.sign(Number(a) - Number(b));
  }
  if (aNumeric !== bNumeric) {
    // Numeric identifiers have lower precedence than alphanumeric ones (§11.4.3).
    return aNumeric ? -1 : 1;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Compares two versions by SemVer precedence (§11): negative if `a` comes before `b`, positive if
 * after, 0 if equal. A pre-release comes before its release: 0.1.0-rc.1 < 0.1.0.
 */
export function compareVersions(a: string, b: string): number {
  const [aCore, aPre] = splitPrerelease(parseVersion(a));
  const [bCore, bPre] = splitPrerelease(parseVersion(b));
  const aParts = aCore.split(".").map(Number);
  const bParts = bCore.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    const difference = (aParts[index] ?? 0) - (bParts[index] ?? 0);
    if (difference !== 0) {
      return Math.sign(difference);
    }
  }
  if (aPre === undefined || bPre === undefined) {
    return aPre === bPre ? 0 : aPre === undefined ? 1 : -1;
  }
  const aIds = aPre.split(".");
  const bIds = bPre.split(".");
  for (let index = 0; index < Math.min(aIds.length, bIds.length); index += 1) {
    const order = compareIdentifiers(aIds[index] ?? "", bIds[index] ?? "");
    if (order !== 0) {
      return order;
    }
  }
  return Math.sign(aIds.length - bIds.length);
}

function splitPrerelease(version: string): [string, string | undefined] {
  const hyphen = version.indexOf("-");
  return hyphen === -1
    ? [version, undefined]
    : [version.slice(0, hyphen), version.slice(hyphen + 1)];
}
