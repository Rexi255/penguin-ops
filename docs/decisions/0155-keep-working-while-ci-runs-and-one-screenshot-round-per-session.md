# 0155. Keep working while CI runs, and one screenshot round per session

- Status: Accepted; partly superseded by
  [0156](0156-cis-chromium-in-cloud-sessions-from-chrome-for-testing.md) (the screenshot round per
  session) and [0158](0158-lighter-checks-for-commits-that-change-only-markdown.md) (the full check
  before commits that change only Markdown)
- Date: 2026-12-15
- Supersedes: [0125](0125-screenshot-tests-of-the-built-renderer-in-playwrights-chromium-with-a-stub-of-the-desktop.md)
  (only the screenshot round of each visual change in cloud sessions)

## Context

In the session of 2026-12-15 the work package M4.3a took about three minutes of work and about
25 minutes of waiting: once for the CI run of a temporary pull request that draws the new
screenshot images (ADR 0125: the cloud's Chromium 158 draws a few pixels differently from CI's
Chromium 159), and once for the CI run on `main` after the push. A CI run takes about 12 minutes.
The owner found this unacceptable for small changes.

Nothing in the rules asked for waiting on the run on `main`: `CLAUDE.md` only says that a red run
on `main` is fixed before any new work. The screenshot round, however, is needed for every visual
change as long as the cloud cannot draw the approved images itself.

## Decision

Agreed with the owner on 2026-12-15:

- **No waiting for CI after a push to `main`.** Claude starts the next work package at once. Before
  the next push, and at the start of every session, Claude checks the latest run on `main`; a red
  run is fixed before anything else is pushed. "A red CI run on `main` is fixed before any new
  work" now means: before any new work is pushed.
- **One screenshot round per session** while the cloud cannot draw the approved images: work
  packages that change the look are committed on the session's branch, each with its tests and
  documentation, and their images are drawn by one CI run of one temporary pull request at the
  end of the session (or when the owner asks). After the owner saw the images, the commits and the
  approved images are pushed to `main` together. Work packages without a visual change go to
  `main` as before. "Work directly on `main`" (ADR 0027) is unchanged otherwise.
- **Targeted tests while working.** During a work package Claude runs only the tests of the
  changed parts (`npx vitest run <path>`); the full `npm run check` runs once before each commit.
- **Claude watches the workflow.** When Claude notices friction in the way of working (waiting,
  repeated manual steps, slow loops, rules that cost more than they bring), it names the cause and
  proposes a concrete fix to the owner without being asked, instead of accepting it.
- The cause of the screenshot round is fixed next: the cloud gets the same Chromium as CI, so that
  it can draw the approved images itself (the next work package). Once it works,
  the screenshot round per session is no longer needed and a new record says so.

## Alternatives considered

- **Keep waiting for every CI run:** safe but slow; a red run is found just as well before the next
  push, and CI on `main` still runs every check.
- **Run fewer checks in CI or skip screenshot tests on small changes:** forbidden by `CLAUDE.md`
  (never weaken a check), and the checks are what make the fast loop safe.
- **Approve images drawn by the cloud's Chromium:** CI would fail on them (ADR 0125: no
  tolerance), and a tolerance would hide real changes.

## Consequences

- A session no longer stops for CI; the cost is that a red run on `main` can be found one package
  later. CI still guards `main`.
- Visual work packages reach `main` later, at the end of the session, all with approved images.
- `CLAUDE.md` (Git, Working rules) and `docs/STATUS.md` describe the new routine.
