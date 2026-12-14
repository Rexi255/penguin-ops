# Status

_Last updated: 2026-12-14_

## Recently completed

- M4.D6a Employee badges: each save slot is a Gnomefield badge of paper with a red strap, the
  company's logo, the penguin as the player's photo, the rank on label tape and the game's
  details; the badges are 56 columns wide (ADR 0145).
- M4.D5 Character portraits: own SVG portraits of Kai, Jana and Herbert drawn with the scene
  classes; levels name a ticket's or a mail's `sender` from the closed list `kai`, `jana`,
  `herbert`; the ticket shows "From" with portrait, name and role, a mail its portrait, every
  promotion Herbert (ADR 0144).
- M4.D4d Dossier folder (M4.D4 complete): the dossier is a sheet of paper in a file folder
  (`--color-folder`) with a tab twelve columns wide; muted ink and stamp ink print its facts and
  achievements; the heading's focus ring is paper ink on the paper (ADR 0143).
- M4.D4c Ticket clipboard: the open ticket is a sheet of paper (6 px corners) on a board a quarter
  cell wide with a clip over its top edge; muted ink, stamp ink, lamp on paper and paper rules
  print its steps, stamp and sections; the inbox's stamp keeps the colour of success (ADR 0142).

## In progress

- None.

## Next 3 steps

1. ROADMAP M4.D6b: the promotion as a full-screen moment that prints a new badge.
2. ROADMAP M4.D7: atmosphere.
3. ROADMAP M4.D8: chapter map.

## Blockers and open questions

- The motion of M4.D3 (the stamp landing, XP counting up, a window lighting up, toasts easing in,
  the logo's blink) and the office objects of M4.D4 (key caps, monitor bezel, ticket clipboard,
  dossier folder) and the employee badges of M4.D6a need the owner's first look on Windows; the cloud sees them only with "reduce
  motion" in screenshots and in unit tests.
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
- The cloud's Chromium (158) draws a few pixels differently from CI's (159), so the screenshot
  tests fail in the cloud. A visual change made in a cloud session gets its new images from the
  artifact `browser-test-results` of a failed CI run on a temporary pull request (ADR 0125); the
  cloud environment allows `productionresultssa0`, `-sa1`, `-sa4`, `-sa5`, `-sa9` and
  `-sa12.blob.core.windows.net` to download it, and GitHub may use another storage host next
  time.
- At 200 % in a 960 × 600 window the German top bar wraps into three lines and "200 XP" is cut off
  at its right edge (approved screenshots `large-game-*`); the top bar needs a compact layout too.
- The playground (ADR 0017) has no rule in `modeRules` yet; it gets one with its world in M4.8
  (ADR 0121).
- The portraits (ADR 0144) and the provisional senders of the prototype levels (`first-steps` from
  Kai, its welcome mail from Herbert, `switch-backup` from Jana) need the owner's review; the
  promotion shows Herbert next to the provisional "Head of IT" text until M4.3.
- The trainee promotion still follows chapter 0 with the provisional "Head of IT" text, and the
  new-game text says the player starts as a trainee; M4.3 moves the promotion to chapter 2 and
  fixes both (ADR 0132). The five achievements are provisional test content; M4.6 decides them.
- "Junior Linux Admin from about level 20": recorded as about chapter 20; confirm with the owner
  when later chapters are planned. The owner's real-life anecdotes are still to come.
- The owner chose "Personalakte" for the new tab; it is "Akte"/"Dossier" so that four tabs fit in
  one row (ADR 0119). Confirm the name.
- The texts of the five prototype levels and their two mails (senders "Head of IT" and "Office,
  2nd floor"), the prototype handbook entries of their nine commands (M4.7 writes the real
  ones), the three chapter titles and the office world's host name `itdesk` were written
  as test content without the owner's review (the prototype's source is not in the repository,
  so levels 2 to 5 follow the titles in `docs/CURRICULUM.md`). The workshop decided the real
  names (ADR 0131); M4.3 renames `itdesk` to `it-pc03` and replaces the senders and texts.
- Linux is verified only by CI; the owner plays on Windows and has no Linux machine, so no
  manual Linux check is planned. CI builds the AppImage but starts the unpacked app, so the
  M5 criterion "the AppImage runs on Linux" needs CI to start the AppImage itself (ROADMAP
  ideas) before v0.1.
- Electron does not start in the cloud container (the end-to-end tests hang there); cloud
  sessions take UI screenshots of the built renderer in Playwright's Chromium with a stub of the
  desktop API. CI still runs the real end-to-end tests. The styleguide tests run in the cloud
  with `STYLEGUIDE_CHROMIUM_PATH` set to the preinstalled Chromium. Playwright's keyboard does
  not reach Electron's `before-input-event`, so the end-to-end tests press F11 with
  `sendInputEvent`.
- Open findings of the code review of 2026-12-04: `commandsUsed` also counts a command that
  stopped with a notice (for example `rm -i`), which can unlock achievements; the main process
  answers `app:close-ready` without checking the sender; a new game is written only at the first
  autosave or when the window closes.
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
