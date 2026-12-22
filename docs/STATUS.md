# Status

_Last updated: 2026-12-22_

## Recently completed

- M5.6a Claude's playthrough on the owner's Windows machine: all 25 tickets on the developer bench
  and all of Story mode in Electron, both in English and German. Fixed: seven "Try it" examples
  that failed in the solved ticket, a wrong tip in `herbert-desktop`, tips that pointed the wrong
  way or were missing (steps done too early, right name in the wrong place, renamed or deleted
  files), and `less`, which swallowed the key after a message such as "Pattern not found". The
  content tests now run every example and 31 typical mistakes (`tests/content/tips.test.ts`),
  an end-to-end test no longer races the fullscreen start on a fast computer, and the slowest
  `grep` test has enough time on a laptop.
- M5.9c The findings of the mutation test run, measured against GNU grep 3.11 and glibc 2.39 in
  the cloud container: `grep` refuses a class or an equivalence class as a range bound
  (`[[:alpha:]-z]`, `[[=a=]-z]`) with "Invalid range end"; `ls` and globs sort `ß` and `ẞ` as
  `ss`, after `ss` and `SS`; every host check of the commands calls `hostOf`.
- M5.9b The open findings of the code reviews: `app:close-ready` is accepted only from the app's
  own page; the browser version saves when its page is hidden or left and imports what the
  desktop imports (ADR 0179); the backup copy of a save is flushed to disk; the save schema finds
  repeated entries in linear time (a 200,000-entry save: 0.3 s instead of 27 s). The finding "a
  new game is written only at the first autosave" no longer held: the game screen autosaves as
  soon as it appears.
- M5.9a CI starts the AppImage itself (ADR 0178): on Linux the packaged end-to-end tests start
  `PenguinOps-<version>.AppImage` through FUSE, as players do, instead of the unpacked app. It
  found an open question: on a default Ubuntu 24.04 Electron AppImages stop at start (below).
- M5.5 The `/release` skill (ADR 0177): `npm run release:prepare -- <version>` sets the version
  in all eight manifests and the lockfile (also the workspaces' exact dependencies on each
  other, which a plain `npm version` would miss) and moves the changelog's "Unreleased" entries
  into the release's section; the skill checks `main`, runs the mutation tests, commits, tags
  and follows the release workflow up to the draft.

## In progress

- Nothing.

## Next 3 steps

1. The owner's decision on the AppImage on a default Ubuntu 24.04 (ADR 0178, below).
2. ROADMAP M5.1-2: the logo polish, which needs the owner's eye.
3. ROADMAP M5.6b: the owner's own playthrough on Windows (sounds, motion, humour, difficulty),
   then M5.7, the tag `v0.1.0` with `/release`.

## Blockers and open questions

- Two questions from M5.6a: mails and achievements all show "Mon 8:00 AM", because the game clock
  moves one second per input (ADR 0104), while the clock in the top bar runs through the working
  day (ADR 0150); and a ticket cannot be started again, so a deleted file is gone until the game
  is loaded again (tips now name a way out where that blocks a ticket). Both need a decision.
- The new tips and examples of M5.6a were written without the owner's review.

- The mutation test policy of ADR 0176 (no `// Stryker disable` comments, no score that fails
  the run) was set without the owner's review.

- The README's screenshots (M5.2) are copies and are not updated with the screenshot tests;
  renew them by hand when the start screen, the game screen or the chapter map change visibly.
- The motion of M4.D3 (the stamp landing, XP counting up, a window lighting up, toasts easing in,
  the logo's blink) and the office objects of M4.D4 (key caps, monitor bezel, ticket clipboard,
  dossier folder), the employee badges of M4.D6a, the promotion moment of M4.D6b and the
  atmosphere of M4.D7 (the clock and the warming ground, the brushed bezel, the penguin coming by)
  need the owner's first look on Windows; the cloud sees them only with "reduce motion" in
  screenshots and in unit tests. The commands `rmdir`, `wc` and `less` need the owner's first try.
- After `npm ci` on npm 11.20, `npm run dev` fails with "Electron uninstall" until
  `npx install-electron` downloads Electron's binary; npm also blocks `electron-winstaller`'s
  install script (ROADMAP ideas).

- The design pass is in transition (ADR 0133): `DESIGN.md` describes "Gnomefield at Night",
  while `tokens.css`, `styles.css` and impeccable's sidecar `apps/ui/.impeccable/design.json`
  still carry "Label Tape & Patch Cable" until M4.D2 to M4.D7 rebuild the screens; the sidecar
  is regenerated with `/impeccable document` at the end. The start screen's scene fades into
  today's rack-black ground until the grounds turn night indigo (ADR 0134).

- The owner has not heard the UI sounds yet (Claude cannot listen); their recipes in
  `apps/ui/src/sounds/ui-sounds.ts` may need tuning after the first game on Windows (ADR 0113).
- The pager of `less` (ADR 0149) has no screenshot scene yet.
- At 200 % in a 960 × 600 window the German top bar wraps into three lines and "200 XP" is cut off
  at its right edge (approved screenshots `large-game-*`); the top bar needs a compact layout too.
- The playground's practice files and intro (ADR 0165) and its place in the inbox (ADR 0166) were
  made without the owner's review. Commands run there count for no achievement; Story mode opens
  it silently after chapter 0.
- The browser version (ADR 0168) is built and published by hand; CI neither builds nor tests it,
  and it ships no third-party notices (ROADMAP ideas).
- The release workflow (ADR 0170) has never run: its first run is the tag of M5.7 (or a test tag
  such as `v0.1.0-rc.1`). It downloads its own files with `gh run download` while the run is
  still going, which only a real run can prove.
- The chapter map (ADR 0167) was built without a mockup review, against the design pass's rule,
  because the owner asked to finish M4 in one go; it needs the owner's look.
- The ticket plans of chapters 1 and 2 (ADR 0162, ADR 0163) and the achievements (ADR 0164)
  were written without a workshop and need the owner's review, like their texts.
- The portraits (ADR 0144), the texts of all eight tickets of chapter 0 and their three mails,
  Herbert's promotion text and the provisional sender of `switch-backup` (Jana) need the owner's
  review, like the achievements and extra goals of ADR 0164.
- "Junior Linux Admin from about level 20": recorded as about chapter 20; confirm with the owner
  when later chapters are planned. The owner's real-life anecdotes are still to come; chapter 0
  has none yet.
- The owner chose "Personalakte" for the new tab; it is "Akte"/"Dossier" so that four tabs fit in
  one row (ADR 0119). Confirm the name.
- The texts of the four prototype levels kept in chapters 1 and 2 (`printer-floor2`,
  `project-folders`, `switch-backup`, `disk-full`), the mail "Office, 2nd floor" and the
  handbook entries of chapters 0 to 2 (M4.7) were written without the owner's review.
- Linux is verified only by CI; the owner plays on Windows and has no Linux machine, so no
  manual Linux check is planned. CI starts the AppImage itself (ADR 0178).
- Open decision for the owner (ADR 0178): on a default Ubuntu 24.04 or later, Electron
  AppImages with the Chromium sandbox stop at start, because AppArmor blocks the user
  namespaces the sandbox needs (CI allows them). Options: a README note with the workaround, an
  AppArmor profile, starting without the sandbox only there, or a `.deb` package.
- Cloud sessions run the end-to-end tests with `npm run e2e:cloud` (as the user `e2e` under
  `xvfb-run`, ADR 0160) and the styleguide and screenshot tests with CI's Chromium from
  `npm run chromium:ci` (ADR 0156); the packaged app is tested only in CI. Playwright's keyboard does
  not reach Electron's `before-input-event`, so the end-to-end tests press F11 with
  `sendInputEvent`.
- Steam release is assumed to be "maybe later" (ADR 0002); confirm with the owner when it
  becomes relevant.
- The developer bench (ADR 0127) has not run in Electron on Windows yet; `npm run dev:developer`
  and the bench need the owner's first try. Its labels are English only. The play test (ADR 0128)
  sees only the bench: mail, the inbox, the career and the game modes are outside it.
- The compact game screen (ADR 0124) needs the owner's review on Windows: F3 as its key, Esc
  staying with the pause menu, and the limit of 90 cells. At 200 % toasts still cover much of
  the terminal for 8 seconds, and the top bar's titles wrap (ROADMAP ideas).
- Electron's default application menu stays, hidden: Ctrl+R reloads the page and Ctrl+Plus or
  Ctrl+Minus zoom in the game (ROADMAP ideas). Whether the game keeps it needs a decision.
- A save whose user name a later world reserves is locked (ADR 0106); the player can only delete
  it or import over it. A way to rename the user is an idea for later. The reserved Debian
  accounts are verified in M6.
- Some details of `ls`, `clear`, `history`, `cat`, `head`, `tail`, `touch`, `rm`, `cp`, `mv` and
  `grep` could not be checked against a real Debian 13 (tests marked `@differential`, ADR 0054
  to ADR 0064); grep 3.11's own source could not be fetched, so grep follows an earlier 3.x
  and its NEWS. Tab completion and history navigation were measured on bash 5.2.21, not on
  Debian 13's 5.2.37 (ADR 0065, ADR 0066). Which words bash brace-expands follows `braces.c`
  from memory (ADR 0174, some cases `@differential`). M6 verifies them.
