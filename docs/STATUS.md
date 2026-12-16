# Status

_Last updated: 2026-12-16_

## Recently completed

- M4.3c, part 1: chapter 0 has its first four tickets (`first-steps` rewritten with the tour of
  the screen and Herbert's welcome mail, `welcome-folder`, `absolute-paths`, `long-names`). The
  end-to-end tests play the whole chapter to the promotion, and the screenshots show the new
  chapter. The screenshot scenes wait for the first ticket's toasts before they open the next
  ticket; opening it while they arrived sometimes left the terminal without the focus in CI.
- End-to-end tests in the cloud (ADR 0160): `npm run e2e:cloud` runs them as an ordinary user
  under `xvfb-run`; all 102 pass in about two minutes, without a CI run.
- UI tests on frozen test content (ADR 0159): `apps/ui/test-content/` keeps the prototype
  levels for the UI tests, so writing the chapters no longer breaks them.
- M4.3b Ticket plan of chapter 0: eight tickets (`first-steps` to the incident `lost-checklist`
  in `/tmp/kai/`), three mails and a tour of the screen as text, agreed with the owner and
  recorded in `docs/CURRICULUM.md` (ADR 0157).
- CI's Chromium in the cloud (ADR 0156): `npm run chromium:ci` installs Playwright's pinned
  headless shell from Chrome for Testing; the cloud draws all 317 screenshots exactly like CI in
  about two minutes, so the temporary pull requests for images are gone.

## In progress

- M4.3c, parts 2 and 3: tickets 5 to 8 of chapter 0, up to the incident `lost-checklist`
  (ADR 0157).

## Next 3 steps

1. ROADMAP M4.3c: the eight levels of chapter 0 and the mail senders (ADR 0157).
2. ROADMAP M4.3d: the trainee promotion moves to chapter 2; the new-game text is fixed.
3. ROADMAP M4.D8: the chapter map.

## Blockers and open questions

- CI on `main` is red (run 49679969793): after the first ticket of chapter 0 is solved, opening
  the next ticket with the keyboard sometimes leaves the terminal without the focus, while the
  first ticket's toasts arrive. It fails in the packaged app on Windows
  (`accessibility.spec.ts`, "plays the first chapter") and made the screenshot
  `game-sandbox-toasts-en-retro-crt` differ; waiting for the toasts in the screenshot scenes
  (commit `ad3c2ad`) did not remove it. It looks like a bug of the game screen's focus, not of
  the tests; fix it before anything else is pushed.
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
- The portraits (ADR 0144), the texts of the first four tickets of chapter 0 and the provisional
  sender of `switch-backup` (Jana) need the owner's review; the
  promotion shows Herbert next to the provisional "Head of IT" text until M4.3.
- The trainee promotion still follows chapter 0 with the provisional "Head of IT" text, and the
  new-game text says the player starts as a trainee; M4.3 moves the promotion to chapter 2 and
  fixes both (ADR 0132). The five achievements are provisional test content; M4.6 decides them.
- "Junior Linux Admin from about level 20": recorded as about chapter 20; confirm with the owner
  when later chapters are planned. The owner's real-life anecdotes are still to come; chapter 0
  has none yet.
- The owner chose "Personalakte" for the new tab; it is "Akte"/"Dossier" so that four tabs fit in
  one row (ADR 0119). Confirm the name.
- The texts of the five prototype levels and their two mails (senders "Head of IT" and "Office,
  2nd floor"), the prototype handbook entries of their nine commands (M4.7 writes the real
  ones) and the three chapter titles were written as test content without the owner's review (the prototype's source is not in the repository,
  so levels 2 to 5 follow the titles in `docs/CURRICULUM.md`). The workshop decided the real
  names (ADR 0131); M4.3c replaces the senders and texts.
- Linux is verified only by CI; the owner plays on Windows and has no Linux machine, so no
  manual Linux check is planned. CI builds the AppImage but starts the unpacked app, so the
  M5 criterion "the AppImage runs on Linux" needs CI to start the AppImage itself (ROADMAP
  ideas) before v0.1.
- Cloud sessions run the end-to-end tests with `npm run e2e:cloud` (as the user `e2e` under
  `xvfb-run`, ADR 0160) and the styleguide and screenshot tests with CI's Chromium from
  `npm run chromium:ci` (ADR 0156); the packaged app is tested only in CI. Playwright's keyboard does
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
