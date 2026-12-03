# Status

_Last updated: 2026-12-03_

## Recently completed

- M3.13 Sandbox free play unlock rules: `modeRules(mode)` in `packages/gameplay` says in one
  place what a mode opens and shows (chapters one after another or all open, mail or none, a
  promotion as a card or a toast); the inbox, the resume of a save and the game screen ask it.
  Sandbox mode now delivers no mail, as ADR 0017 asks: its Mail tab says why, a Sandbox save
  drops its mails, and the Sandbox card of the new game screen mentions it (ADR 0121). The mail
  tests of the game screen use Story games; the end-to-end Sandbox save has no mail.
- M3.12c Promotions (M3.12 complete): a rank that rises opens a card over the game in Story
  mode ("Promotion", the new rank in display size, the Head of IT's text `promotions.<rank>`,
  "Back to work" or Esc); Sandbox mode shows a toast that opens the dossier. The loader requires
  a text for every promotion. The four tabs now fit in one row in English too, and the card lies
  above the toasts (ADR 0120). The end-to-end tests close the card after the first ticket and wait
  for it before they press Esc.
- M3.12b Achievements: `content/progression.yaml` lists achievements with one condition each
  (tickets solved, extra goals reached, chapters completed, XP, a command used), with title and
  description in the UI catalogs. The level session records the commands that ran; save format 3
  keeps the commands used and the unlocked achievements (a v2 save gets what its tickets earned).
  A new achievement prints out as a yellow toast that opens the new Dossier tab ("Akte") with
  rank, XP, solved tickets and every achievement's state (ADR 0119). The end-to-end test save is
  now format 3.
- M3.12a XP and ranks: `content/progression.yaml` lists the ranks (intern, trainee, admin,
  senior admin), a chapter in `chapters.yaml` names the rank its completion promotes to, and the
  rank names are UI texts `ranks.<id>`; the loader checks all three. XP and rank are derived from
  the tickets, not saved. The top bar shows the rank on white tape, the chapter's tickets as
  segments and the XP; a save slot shows the rank (ADR 0118). A focus target of the game screen
  (F2's handbook search) now waits for a render that shows it, after an end-to-end test lost it.

## In progress

- Nothing.

## Next 3 steps

1. ROADMAP M3.14: accessibility basics and automated axe checks.
2. ROADMAP M3.15: screenshot tests of all main screens.
3. ROADMAP M3.16: developer mode UI (hidden) and a test that release builds disable it.

## Blockers and open questions

- The owner has not heard the UI sounds yet (Claude cannot listen); their recipes in
  `apps/ui/src/sounds/ui-sounds.ts` may need tuning after the first game on Windows (ADR 0113).
- The start, save slot, new game, settings and game screens, the pause menu, the slot menu and
  dialogs, the terminal, the ticket panel, the inbox, the mail panel, the toasts, the handbook,
  the top bar's career, the dossier and the promotion card have no screenshot tests yet; the
  screenshot test setup for all screens, languages and the four colour schemes (and the two
  effects, ADR 0112) is ROADMAP M3.15.
- The playground (ADR 0017) has no rule in `modeRules` yet; it gets one with its world in M4.8
  (ADR 0121).
- The ranks, the chapters' promotions, the rank names, the three promotion texts and the five
  achievements are provisional test content (ADR 0118 to ADR 0120); the story workshop (M4.1)
  and M4.6 decide them.
- The owner chose "Personalakte" for the new tab; it is "Akte"/"Dossier" so that four tabs fit in
  one row (ADR 0119). Confirm the name.
- The texts of the five prototype levels and their two mails (senders "Head of IT" and "Office,
  2nd floor"), the prototype handbook entries of their nine commands (M4.7 writes the real
  ones), the three chapter titles and the office world's host name `itdesk` were written
  as test content without the owner's review (the prototype's source is not in the repository,
  so levels 2 to 5 follow the titles in `docs/CURRICULUM.md`); the story workshop (M4) replaces
  them.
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
- Steam release is assumed to be "maybe later" (ADR 0002); confirm with the owner when it
  becomes relevant.
- A hint asked for with the game command `hint` is announced twice to screen readers, by the
  terminal's log and the ticket panel (ADR 0103); M3.14 decides which stays quiet.
- At a large font size in a small window the game screen is cramped (at 200 % in 960 × 600 px
  the terminal has about 27 columns); a layout for large font sizes belongs to M3.14 (ADR 0110).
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
