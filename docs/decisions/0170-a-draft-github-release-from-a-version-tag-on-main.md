# 0170. A draft GitHub Release from a version tag on main

- Status: Accepted
- Date: 2026-12-17
- Supersedes: –

## Context

ADR 0002 says that CI builds the releases and that they are published on GitHub Releases; ADR
0034 leaves publishing to the release pipeline of ROADMAP M5.3 (`publish: null`). The README
already sends players to the Releases page. CI builds both packages on every push to `main`, but
only as workflow artifacts that expire after seven days.

The installer is not code-signed (README), and the owner plays on Windows: a release should be
looked at before players can download it.

## Decision

- `.github/workflows/release.yml` runs when a tag `v*` is pushed.
- A first job checks that the tagged commit is on `main`, and runs
  `scripts/release-notes.ts <tag> <file>`: the tag must be `v` plus a Semantic Versioning version
  (such as `v0.1.0` or `v0.2.0-rc.1`), the version must equal the version in
  `apps/desktop/package.json` (which names the files and is shown in the game), and
  `CHANGELOG.md` must have a non-empty section `## [<version>]`. Its text, without the link
  references at the end, becomes the release notes. Any failure stops the release before
  anything is built.
- The Linux and the Windows job do what CI does (`npm run check` or `npm test`, the end-to-end
  tests, `npm run package`, the tests of the packaged app) without the npm cache, and upload the
  AppImage, the installer and the third-party notices (ADR 0169).
- The last job alone gets `contents: write`. It runs no npm code: it downloads this run's files
  with `gh run download` and creates the release with `gh release create --draft --verify-tag`,
  titled "PenguinOps <version>", marked as a pre-release when the version has a pre-release part.
- The owner reads the draft and publishes it by hand on GitHub. Setting the version, writing the
  changelog section and tagging are the job of the `/release` skill (ROADMAP M5.5).

## Alternatives considered

- **Publish the release at once:** faster, but an unsigned installer would reach players before
  anyone has seen the release page.
- **Set the version from the tag in CI:** the commit in the repository would then carry another
  version than the files built from it.
- **electron-builder's own publishing to GitHub:** needs a write token in the jobs that run
  `npm ci` and all build tools; the split keeps that token away from third-party code.
- **Reuse `ci.yml` with `workflow_call`:** would change the CI workflow for a second caller; the
  release builds are short enough to repeat.

## Consequences

- A release is: version and changelog section on `main`, a tag `vX.Y.Z`, a green release run,
  and one click on "Publish release". The README's download links work from the first published
  release on.
- A failed run leaves no release behind; the tag can be deleted, fixed and pushed again.
- The AppImage is still tested only unpacked in CI (ROADMAP ideas); the release does not change
  that.
