// `npm run release:prepare -- <version> [--date YYYY-MM-DD]` (ADR 0177), used by the `/release`
// skill: sets the version in every package.json and in package-lock.json, and turns the
// "Unreleased" section of CHANGELOG.md into the section of the release. Writes nothing unless every
// check passes; commits and tags nothing. Exits with code 1 when the release cannot be prepared.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { ReleaseError } from "./release-notes/notes.ts";
import { planRelease } from "./release-prepare/plan.ts";

const root = join(import.meta.dirname, "..");

const USAGE = "Usage: npm run release:prepare -- <version> [--date YYYY-MM-DD]";

/** Today's date in the local time zone, `YYYY-MM-DD`. */
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${String(now.getFullYear())}-${month}-${day}`;
}

function fromRoot(path: string): string {
  return join(root, ...path.split("/"));
}

try {
  let parsed;
  try {
    parsed = parseArgs({
      args: process.argv.slice(2),
      allowPositionals: true,
      strict: true,
      options: { date: { type: "string" } },
    });
  } catch (error) {
    throw new ReleaseError(error instanceof Error ? error.message : String(error));
  }
  const [version, ...rest] = parsed.positionals;
  if (version === undefined || rest.length > 0) {
    throw new ReleaseError("Expected exactly one version.");
  }
  const plan = planRelease({
    version,
    date: parsed.values.date ?? today(),
    read: (path) => readFileSync(fromRoot(path), "utf8"),
  });
  for (const file of plan.files) {
    writeFileSync(fromRoot(file.path), file.text);
  }
  console.log(`Prepared version ${plan.version} (was ${plan.previousVersion}):`);
  for (const file of plan.files) {
    console.log(`  ${file.path}`);
  }
} catch (error) {
  if (error instanceof ReleaseError) {
    console.error(`The release cannot be prepared: ${error.message}\n\n${USAGE}`);
  } else {
    console.error(
      `The release cannot be prepared: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  process.exitCode = 1;
}
