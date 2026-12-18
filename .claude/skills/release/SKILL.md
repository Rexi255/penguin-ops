---
name: release
description: Releases a new PenguinOps version - checks main and CI, runs the mutation tests, sets the version and the changelog section with npm run release:prepare, commits, tags vX.Y.Z and follows the release workflow until its draft is ready. Only run when the user types /release.
disable-model-invocation: true
---

# Release

Release one version of PenguinOps (ADR 0170, ADR 0177). The release workflow builds the files
from the tag and creates a draft GitHub Release; this skill prepares everything before the tag
and follows the workflow. The owner publishes the draft by hand. Everything written into the
repository is English; talk to the user in German.

## 1. Check the starting point

Stop and report in German if any of these fails; fix it first (CLAUDE.md, Git), then start again.

- The working tree is clean and `main` equals `origin/main`: `git status`, `git fetch origin main`,
  `git log --oneline origin/main..HEAD` and `HEAD..origin/main` are empty.
- The latest CI run on `main` is green: `gh run list --branch main --workflow CI --limit 1`
  (or `gh api "repos/Rexi255/penguin-ops/actions/runs?branch=main&per_page=5"`).
- `npm run check` passes.

## 2. Choose the version

- Read the current version (`apps/desktop/package.json`) and the "Unreleased" section of
  `CHANGELOG.md`. If it has no entry, there is nothing to release: stop.
- Propose a version by Semantic Versioning while the major version is 0: new chapters, commands
  or features raise the minor version (`0.1.0` → `0.2.0`), only fixes the patch version
  (`0.1.0` → `0.1.1`). A pre-release for a test of the pipeline gets `-rc.N` (`0.2.0-rc.1`).
- Read the "Unreleased" entries as a player would: every entry is player-visible, understandable
  without the code, and in the right section (Added, Changed, Fixed, Removed). Propose
  corrections.
- Ask the user in German for the version and the corrections, and wait for the answer.

## 3. Run the mutation tests

- Run `npm run test:mutation` in the background (about an hour on four cores; ADR 0176) and
  continue with step 4 while it runs, without committing.
- Afterwards compare the score with the last run recorded in ADR 0176 or in a later record.
  For every file whose score dropped, look at its survivors in `reports/mutation/`: kill each
  one that is not of a kind ADR 0176 lists, with a new or sharper test, as a commit of its own
  before the release commit. The score fails nothing (ADR 0176), so a remaining drop is reported
  to the user, not hidden.
- A pre-release (`-rc.N`) may skip the run if the user says so; a release never skips it.

## 4. Prepare the release commit

- Apply the agreed corrections to the "Unreleased" entries.
- Run `npm run release:prepare -- <version>`. It sets the version in every `package.json`,
  in `package-lock.json` (also the workspaces' dependencies on each other) and moves the
  "Unreleased" entries into `## [<version>] - <today>`. It writes nothing if a check fails; read
  its message, fix the cause and run it again. Never set versions or move entries by hand.
- Documentation duty (CLAUDE.md): `docs/STATUS.md` names the release under Recently completed,
  `docs/ROADMAP.md` ticks the release item if there is one, and `README.md`'s status note and
  install section say that the version can be downloaded once the first release exists.
- Run `npm run check`, then commit `chore: release v<version>` on `main` and push it.

## 5. Tag

- Create an annotated tag on the release commit and push it:
  `git tag -a v<version> -m "PenguinOps <version>"` and `git push origin v<version>`.
- If the environment refuses to push the tag, tell the user in German how to push it from
  their own computer (`git fetch origin`, `git tag -a v<version> -m "PenguinOps <version>"
  origin/main`, `git push origin v<version>`) and stop here.

## 6. Follow the release workflow

- Find the run of the workflow "Release" for the tag
  (`gh api "repos/Rexi255/penguin-ops/actions/runs?event=push&per_page=5"`, the run whose
  `head_branch` is the tag) and wait for it to finish; check again every few minutes.
- Green: tell the user in German, step by step, to open the draft on the Releases page, check
  the title, the notes, the three files (`PenguinOps-Setup-<version>.exe`,
  `PenguinOps-<version>.AppImage`, `third-party-notices.txt`), install the setup on Windows
  once, and then choose "Publish release".
- Red: read the failed job's log and fix the cause on `main` (CLAUDE.md, Git). The release
  workflow leaves no release behind (ADR 0170). Delete the tag
  (`git push origin :refs/tags/v<version>`, `git tag -d v<version>`) and go on with step 5 on
  the commit with the fix; the version and the changelog section stay as they are.

## 7. Summary (German, terse, at most 8 lines)

- The version, the tag, the release run and what the user still has to do (check and publish
  the draft).
- The mutation score and anything it found.
