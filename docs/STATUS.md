# Status

_Last updated: 2026-12-16_

## Recently completed

- A command that stopped with a game notice (an option not simulated, `hint` in a pipe) no longer
  joins the commands used, so it unlocks no achievement such as "Less is more".
- M4.7 Handbook: all 17 commands of chapters 0 to 2 have entries; the prototype entries got
  examples with patterns (`cp`, `mv`, `rm`), `ls -la`, an absolute `cd` and the options `cp -v`
  and `rm -v`.
- M4.6 Achievements and extra goals (ADR 0164, for the owner's review): twelve achievements from
  "First ticket closed" to "Clean desk", and four new extra goals (`hidden-files`,
  `inventory-count`, `quarter-reports`, `newsletter-subscribers`), eight in all.
- M4.5 Chapter 2 "Tidying up": eight tickets (ADR 0163, for the owner's review), with the new
  `empty-folders` (`rmdir`), `sort-scans` (`*`), `quarter-reports` (`?`, `[1-3]`), the side
  ticket `rename-files` and Herbert's review `herbert-desktop`; a handbook entry for `rmdir`.
  `disk-full` shows `rm -v` instead of `rm -i`, which the game does not simulate.
- M4.4 Chapter 1 "What others left behind": nine tickets on reading files (ADR 0162, written
  without a workshop for the owner's review): `badge-office`, `printer-floor2`, `bernds-notes`
  (`less`), `backup-log` (`head`, `tail`), `inventory-count` (`wc`), `hidden-files` (`ls -a`),
  the side ticket `whose-folder` (`ls -l`), the review `newsletter-subscribers` and the incident
  `handover` with Herbert's thanks mail; handbook entries for `less`, `head`, `tail` and `wc`.

## In progress

- Nothing.

## Next 3 steps

1. ROADMAP M4.8: the playground world. Proposed split: M4.8a the playground's content (its own
   files on the office world, an intro text) with a loader and a level session without rules,
   and a mode rule (open from the start in Sandbox mode, after chapter 0 in Story mode); M4.8b
   its entry in the inbox and a game screen without ticket, XP or save. Open question for the
   owner: may the playground keep its files between visits (a save field) or start fresh?
2. ROADMAP M4.D8: the chapter map.
3. ROADMAP M5.2: the player README.

## Blockers and open questions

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
- The playground (ADR 0017) has no rule in `modeRules` yet; it gets one with its world in M4.8
  (ADR 0121).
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
  manual Linux check is planned. CI builds the AppImage but starts the unpacked app, so the
  M5 criterion "the AppImage runs on Linux" needs CI to start the AppImage itself (ROADMAP
  ideas) before v0.1.
- Cloud sessions run the end-to-end tests with `npm run e2e:cloud` (as the user `e2e` under
  `xvfb-run`, ADR 0160) and the styleguide and screenshot tests with CI's Chromium from
  `npm run chromium:ci` (ADR 0156); the packaged app is tested only in CI. Playwright's keyboard does
  not reach Electron's `before-input-event`, so the end-to-end tests press F11 with
  `sendInputEvent`.
- Open findings of the code review of 2026-12-04: the main process answers `app:close-ready`
  without checking the sender; a new game is written only at the first autosave or when the
  window closes.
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
  Debian 13's 5.2.37 (ADR 0065, ADR 0066). M6 verifies them.
