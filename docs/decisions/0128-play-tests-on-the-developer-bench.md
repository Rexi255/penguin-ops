# 0128. Play tests on the developer bench

- Status: Accepted
- Date: 2026-12-04
- Supersedes: –

## Context

ADR 0025 plans a `/playtest` skill (ROADMAP M3.17): Claude plays a level as a player would and
reports what does not work for a player, before the owner plays it. Claude cannot play the game
by hand: in cloud sessions Electron does not start (the end-to-end tests hang there), and Claude
sees the game only through screenshots and text. The screenshot tests (ADR 0125) already run the
built renderer in Playwright's Chromium with a stub of the desktop API, and the developer bench
(ADR 0127) opens any level at any step, plays reference solutions and shows the state of every
check rule.

The questions were what the skill drives, how Claude says what to play, and what it gets back.

## Decision

- **A runner, `npm run playtest -- <play-file.json> [--out <folder>]`** (`scripts/playtest.ts`).
  It builds the renderer with the screenshot tests' Vite configuration into a folder of its own,
  serves it with Vite's preview server on a free port, and opens it in Playwright's Chromium
  (`STYLEGUIDE_CHROMIUM_PATH` for an installed Chromium, as for the styleguide tests) with a stub of
  the desktop that turns the developer mode on, at the size of a new game window. In each language
  of the play file it opens the level on the developer bench and does the actions one after the
  other.
- **A play file in JSON** (`scripts/playtest/play-file.ts`): the level, an optional step, the
  languages (both by default), a reference player and a colour scheme, and the actions: an input
  line to type and enter, text to type without Enter, a key to press (Tab, the arrow keys, Ctrl+C
  and the others the terminal knows), the next hint, a reference solution to auto-play, and a
  restart. The runner rejects a play file with an unknown field, action or key, and a level, step
  or solution the bench does not offer, with a message that says what is wrong.
- **What it gives back:** after the start and after every action a screenshot, and per language a
  transcript in Markdown (`scripts/playtest/transcript.ts`) with what the terminal added, the
  ticket panel's text and the rules (each rule with "holds" or "fails", indented under `all`,
  `any` and `not`) when they changed, and the page's errors. The output goes to
  `playtest-results/<play file name>/`, which git ignores; a run removes only the files an earlier
  run wrote there.
- **The `/playtest` skill** (`.claude/skills/playtest/SKILL.md`) tells Claude how to plan a play
  test from the player's side (the ticket, the hints and what the curriculum has taught, not the
  reference solutions), which mistakes to try, how to run it, what to check in the transcripts and
  screenshots, and how to report the findings to the owner in German without changing anything.

## Alternatives considered

- **A Playwright test project with the play file in an environment variable:** the screenshot
  tests' configuration would start the styleguide's development server too, and a test runner is
  meant to pass or fail, not to record a play; a script takes its arguments on every platform.
- **Playing the real game screen with a new game:** it would show mail, toasts and the career too,
  but it can only reach the first ticket of a new game, and every later level would need a save
  game written for it. The bench reaches every level and step and shows the rules; the screens
  around it are covered by the screenshot tests and the owner's play-through (M5.6).
- **Driving the packaged or built Electron app:** it does not start in the cloud, where most
  sessions run.
- **Only the reference solutions, without a play file:** the content tests already prove that
  they solve; a play test is about the way a player who does not know them goes.

## Consequences

- A new level (`/new-level`) and changed hints or tips can be play-tested in both languages
  without the owner, before the owner plays them.
- The play test sees what the bench shows: the ticket, the terminal and the rules, at the default
  font size. Mail, the inbox, the career, toasts and the game modes are outside it.
- Text that is visually hidden for screen readers (the announcement of a new hint) appears in the
  transcript's ticket panel too.
- The runner's browser code is checked by running it; its file format and transcript have unit
  tests.
