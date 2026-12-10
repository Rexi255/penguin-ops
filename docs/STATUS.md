# Status

_Last updated: 2026-12-10_

## Recently completed

- M4.D3a The "solved" stamp: solved tickets carry a stamp with the word "Solved" in capitals,
  6 degrees askew, in the colour of success until the rows become paper (M4.D4), in the inbox
  and in the ticket panel, where it lands with the first reward moment (700 ms,
  `--motion-duration-reward`, zero with "reduce motion") only when the player solves the ticket
  (ADR 0136). M4.D3 is split into D3a to D3d.
- M4.D2b Continue (M4.D2 complete): the start screen's first entry plays the game with the
  latest "last played" directly and has the focus; it is the first paper button, with three new
  paper tokens in every scheme, and its focus ring stands on the ground beside the paper
  (ADR 0135). Its approved screenshots `start-continue-*` come from CI.
- M4.D2a Start screen as a scene: the night office of Gnomefield (rack with blinking LEDs,
  gnomes, the coffee machine at `10.0.4.2`, the printer, the penguin at its desk) as an inline
  SVG whose colours are 17 decorative `--color-scene-*` tokens in every scheme; the menu stands
  on a shade of the plain ground, idle loops run on `--motion-duration-idle`, which "reduce
  motion" zeroes. The logo keeps its orange and Inter 600 stays the display face (ADR 0134).
- M4.D1 Design direction: the owner chose an entirely new visual world, "Gnomefield at Night":
  the company building as a cut-away dollhouse in which every solved ticket switches on a light,
  night-indigo grounds, paper objects, lamp amber as the player's light, own SVG illustrations
  whose colours are tokens, soft depth, and a calm motion grammar (rewards, ease-ins, idle loops
  only in illustrations, nothing in the terminal). It supersedes "Label Tape & Patch Cable"
  (ADR 0133); `DESIGN.md` is rewritten as the target, and the approved mockup of the start screen
  and a solved ticket is `docs/mockups/design-direction.html`.
- M4.1 Story workshop, part 2 (M4.1 complete): Bernd burned out and opened a café; his traces
  are a changing login greeting and a nightly clean-up cron job, and the solution comes well
  after chapter 14, which is no longer a finale (about 50 chapters are the target for v1.0).
  Six Linux ranks from intern to lead Linux engineer replace the provisional four; promotions
  come about every 10 to 20 chapters, the first after chapter 2. Fixed running gags: the coffee
  machine with an IP, "It's always DNS", the printer on the second floor, and rarely Herbert
  printing the internet (ADR 0132).

## In progress

- None.

## Next 3 steps

1. ROADMAP M4.D3b: XP counting up and toasts that ease in.
2. ROADMAP M4.D3c: the building strip with a window lighting up per solved ticket.
3. ROADMAP M4.D3d: the remaining idle details.

## Blockers and open questions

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
  cloud environment allows `productionresultssa1`, `productionresultssa5` and
  `productionresultssa9.blob.core.windows.net` to download it, and GitHub may use another storage
  host next time.
- At 200 % in a 960 × 600 window the German top bar wraps into three lines and "200 XP" is cut off
  at its right edge (approved screenshots `large-game-*`); the top bar needs a compact layout too.
- The playground (ADR 0017) has no rule in `modeRules` yet; it gets one with its world in M4.8
  (ADR 0121).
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
