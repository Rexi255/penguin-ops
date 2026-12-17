// Writes the third-party notices of the app (ADR 0169) to the file given as the only argument.
// `npm run package` runs it between the build and electron-builder, which copies the file into the
// installed app. Exits with code 1 when a shipped package has no license or no license file.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import {
  findLicenseFile,
  formatNotices,
  NoticesError,
  shippedPackages,
  type PackageNotice,
} from "./third-party-notices/notices.ts";

const root = join(import.meta.dirname, "..");

try {
  const [target, ...rest] = process.argv.slice(2);
  if (target === undefined || rest.length > 0) {
    throw new NoticesError("usage: node scripts/write-third-party-notices.ts <output file>");
  }
  const outputFile = resolve(target);
  const packages = shippedPackages(readFileSync(join(root, "package-lock.json"), "utf8"));
  const notices: PackageNotice[] = packages.map((item) => {
    const folder = join(root, ...item.path.split("/"));
    const licenseFile = findLicenseFile(readdirSync(folder));
    if (licenseFile === undefined) {
      throw new NoticesError(
        `${item.name}@${item.version} has no license file (LICENSE, LICENCE or COPYING) in ${folder}.`,
      );
    }
    return { ...item, licenseFile, licenseText: readFileSync(join(folder, licenseFile), "utf8") };
  });
  mkdirSync(dirname(outputFile), { recursive: true });
  writeFileSync(outputFile, formatNotices(notices));
  console.log(`Wrote the notices of ${String(notices.length)} packages to ${outputFile}.`);
} catch (error) {
  console.error(
    `Third-party notices could not be written: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}
