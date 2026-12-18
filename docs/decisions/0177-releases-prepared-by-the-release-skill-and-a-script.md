# 0177. Releases prepared by the release skill and a script

- Status: Accepted
- Date: 2026-12-18
- Supersedes: –

## Context

ADR 0170 builds a draft GitHub Release from a version tag on `main` and leaves everything before
the tag to the `/release` skill of ROADMAP M5.5: setting the version, writing the changelog
section and tagging. ADR 0176 asks for a mutation test run of the engine before each release.

The version lives in eight `package.json` files (the root and seven workspaces) and in
`package-lock.json`. The workspaces depend on each other with the exact version
(`"@penguin-ops/ui": "0.0.0"`), so changing only the `version` fields breaks `npm ci`: npm would
look for the old version of the workspace in the registry. Editing nine files by hand at every
release is the kind of repeated manual step that goes wrong once.

## Decision

- `npm run release:prepare -- <version> [--date YYYY-MM-DD]` (`scripts/release-prepare.ts`,
  rules in `scripts/release-prepare/`) prepares the files of a release commit:
  - The version must be Semantic Versioning 2.0.0 without build metadata and without a leading
    `v` (`0.1.0`, `0.2.0-rc.1`), and newer by SemVer precedence than the current version, which
    every manifest must share.
  - It sets the version in every `package.json`, keeping each file byte for byte apart from
    its top-level `version` line and its dependencies on other workspaces. A dependency on a
    workspace that does not ask for exactly the current version stops the script.
  - It sets the same versions in `package-lock.json` as `npm install` would, and writes the
    lockfile in npm's own format, so only version lines change.
  - It moves the entries under `## [Unreleased]` of `CHANGELOG.md` into a new section
    `## [<version>] - <date>` (today by default), drops `###` subsections without entries and
    leaves `## [Unreleased]` empty. An "Unreleased" section without entries, or a version that
    already has a section, stops the script.
  - It checks everything before it writes anything, and it neither commits nor tags.
- The skill `.claude/skills/release/SKILL.md` runs only when the user types `/release`. It
  checks that `main` is clean, pushed and green; proposes the version (while the major version
  is 0: new chapters, commands or features raise the minor version, fixes alone the patch
  version, a test of the pipeline gets `-rc.N`) and reviews the "Unreleased" entries with the
  owner; runs `npm run test:mutation` and kills new surviving mutants that are not of a kind
  ADR 0176 lists; runs the script; commits `chore: release v<version>` on `main`; pushes an
  annotated tag `v<version>`; follows the release workflow and tells the owner how to check and
  publish the draft. A failed release run is fixed on `main` and the tag is moved to the fix.
- Pre-releases may skip the mutation run when the owner says so; releases never do.

## Alternatives considered

- **`npm version <version> --workspaces --include-workspace-root`:** npm sets the `version`
  fields but not the workspaces' exact dependencies on each other, and it needs the registry for
  the lockfile; it also does nothing with the changelog.
- **Only instructions in the skill, no script:** the steps would be redone by hand at each
  release, with no test that they are right.
- **Workspace dependencies as `*` instead of the exact version:** a release would then touch only
  the `version` fields, but it changes every manifest once and hides a wrong local install
  behind any version.
- **Tagging in the script:** the tag is pushed after the release commit is on `main`; keeping git
  out of the script keeps it testable without a repository.

## Consequences

- A release is one command plus a commit and a tag; the tests of `scripts/release-prepare/`
  check every rule above, and one of them runs the script's rules on the repository's own
  manifests and lockfile.
- The workspaces keep depending on each other with the exact version; a new workspace has to do
  the same, or the script stops.
- The mutation run makes a release take about an hour longer.
