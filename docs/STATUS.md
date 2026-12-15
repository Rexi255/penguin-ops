# Status

_Last updated: 2026-12-15_

## Recently completed

- M4.3a Workstation `it-pc03`: the office world's host `itdesk` is now `it-pc03` with
  `/etc/hosts` for `it-pc03.gnomefield.internal`, and the characters `bernd`, `kai`, `jana` and
  `herbert` have accounts with private homes on it, so their names are reserved (ADR 0154).
  M4.3 is split into M4.3a to M4.3d.
- M4.D7c Penguin companion (M4.D7 complete): with every new hint of the open ticket the penguin
  slides up at the bottom right of the terminal for 6 seconds with a bubble "Hint 2 of 3";
  decorative and hidden from screen readers (ADR 0153).
- M4.D7b Depth: the monitor bezel is brushed metal, fine grain with a band of sheen on its top
  edge, with the new decorative tokens `--color-bezel-grain` and `--color-bezel-sheen` (ADR 0151);
  the sheen has hard stops, as Chromium dithered its fade differently per run (ADR 0152).
- M4.D7a Workstation clock: every chapter is a working day from Mon 08:30 to 17:30 by its solved
  tickets; the top bar shows `Mon 09:14 · it-pc03`, and the top bar and the footer warm in five
  steps to `--color-surface-ground-evening` (ADR 0150), a divider pair more in the high contrast
  scheme. M4.D7 is split into D7a to D7c.
- M4.D6b Promotion moment (M4.D6 complete): a promotion fills the window; the badge printer prints
  the player's new employee badge (penguin, user name, new rank) next to Herbert Zwerg, the text
  and "Back to work"; new screenshot scene `small-promotion` (ADR 0146).

## In progress

- None.

## Next 3 steps

1. ROADMAP M4.3b: the ticket plan of chapter 0 "First day" with the owner.
2. ROADMAP M4.3c: the levels of chapter 0 and the mail senders (with M4.D8's chapter map).
3. ROADMAP M4.3d: the trainee promotion moves to chapter 2; the new-game text is fixed.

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
- The cloud's Chromium (158) draws a few pixels differently from CI's (159), so the screenshot
  tests fail in the cloud. A visual change made in a cloud session gets its new images from the
  artifact `browser-test-results` of a failed CI run on a temporary pull request (ADR 0125); the
  cloud environment allows `productionresultssa0` to `-sa19.blob.core.windows.net` to download
  it; GitHub may use another storage host. The pager of `less` (ADR 0149) has no screenshot scene
  yet.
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
  ones) and the three chapter titles were written as test content without the owner's review (the prototype's source is not in the repository,
  so levels 2 to 5 follow the titles in `docs/CURRICULUM.md`). The workshop decided the real
  names (ADR 0131); M4.3c replaces the senders and texts.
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
