# 0169. Ship the license texts of the bundled npm packages as generated third-party notices

- Status: Accepted
- Date: 2026-12-17
- Supersedes: –

## Context

electron-vite bundles the code of the app's npm dependencies (React, zod, yaml,
intl-messageformat and a few more) into `out/`, so the installer and the AppImage contain that
code. Their licenses (MIT, ISC, BSD-3-Clause) allow this on one condition: the copyright notice
and the license text travel with every copy. Until now nothing shipped them; ROADMAP M5.3 asks
for "generated dependency license texts" in every release. Electron and Chromium are covered by
electron-builder, which puts `LICENSE.electron.txt` and `LICENSES.chromium.html` into the
installation folder; the fonts' licenses ship in `resources/licenses/fonts/` (ADR 0085).

The license check (ADR 0032) already reads `package-lock.json` and tells runtime packages from
development packages: npm marks a package `dev` when no runtime dependency of a workspace reaches
it.

## Decision

- `scripts/write-third-party-notices.ts <output file>` writes one plain text file: a header that
  names PenguinOps' MIT license and where Electron's, Chromium's and the fonts' licenses are, a
  list of every shipped package with version and license, and then the full license text of
  each.
- The shipped packages are the runtime packages of the lockfile (`scripts/third-party-notices/`,
  reusing the lockfile reader of the license check), sorted by name and version, each name and
  version once. The license text comes from the package folder's `LICENSE`, `LICENCE` or
  `COPYING` file, with or without a suffix such as `-MIT` and an extension such as `.md`; the
  shortest name wins.
- The script fails, and so does `npm run package`, when a shipped package declares no license
  or has no license file. Nobody fills a gap by hand.
- `npm run package` runs the script between the build and electron-builder and writes
  `apps/desktop/generated/licenses/third-party-notices.txt`, which is ignored by Git.
  electron-builder copies it as an extra resource to `resources/licenses/third-party-notices.txt`
  of the installed app, next to the fonts' licenses.
- A test (`scripts/third-party-notices/shipped-imports.test.ts`) reads every source file of the
  shipped workspaces and fails when one imports a package that is not a runtime package of the
  lockfile, because Vite would bundle it without its license text.
- The end-to-end test of the packaged app checks that the file is in the resources folder and
  lists React and zod.

## Alternatives considered

- **A Rollup plugin that collects the bundled modules during the build:** exact to the module,
  but the main process, the preload script and the renderer are three separate builds, and the
  well-known plugins for this are new dependencies. The lockfile is already read by the license
  check and the import test closes the gap that the lockfile alone leaves.
- **A committed notices file with a test that it is up to date:** every Dependabot update of
  React or zod would turn red until someone regenerates the file.
- **Only a link to the packages' repositories:** does not meet the licenses' condition that the
  text ships with the copy.

## Consequences

- Every installer and AppImage contains the license texts; the release pipeline (ADR 0170) also
  attaches the file to the GitHub Release.
- The list can be longer than what Vite really bundles, for example when a dependency is only
  used in tests of a shipped workspace. Listing a license too many is harmless; one too few is
  what the import test prevents.
- The browser version (ADR 0168) does not ship the file yet; it is published by hand and not
  part of a release.
