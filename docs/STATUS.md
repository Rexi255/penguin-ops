# Status

_Last updated: 2026-12-03_

## Recently completed

- M3.12a XP and ranks: `content/progression.yaml` lists the ranks (intern, trainee, admin,
  senior admin), a chapter in `chapters.yaml` names the rank its completion promotes to, and the
  rank names are UI texts `ranks.<id>`; the loader checks all three. XP and rank are derived from
  the tickets, not saved. The top bar shows the rank on white tape, the chapter's tickets as
  segments and the XP; a save slot shows the rank (ADR 0118). A focus target of the game screen
  (F2's handbook search) now waits for a render that shows it, after an end-to-end test lost it.
- M3.11c Handbook (M3.11 complete): the Handbook tab lists the commands of every opened ticket
  with their summaries below a search field (names and summaries, every word, ignoring case); a
  row opens the entry with explanation, options and examples. F2, the footer's "F2 Handbook" and
  the pause menu's Handbook entry focus the search. The texts live in `content/handbook/`
  (`commands.yaml` plus `en.yaml`/`de.yaml`); every command in `teaches` needs an entry, and the
  content test runs every option and example in the engine (ADR 0117). The end-to-end tests
  expect the Handbook entry in the pause menu and open the handbook with F2.
- M3.11b Toasts for new mail: every mail that arrives while the player plays prints out as a
  toast over the terminal's top right corner (violet mail tape, sender, subject), at most three,
  newest first, in a polite live region named "Notifications". A toast never takes the focus,
  opens its mail in the Mail tab, can be dismissed and goes away after eight seconds unless the
  pointer or focus is on it or the game is paused. A new mail plays the notification unless the
  same change already played a ticket sound (ADR 0116).
- M3.11a Mail: a level can send mails (`mails` in level.yaml with `on: opened` or `on: solved`;
  sender, subject and body in the catalogs). The game delivers them unread at the game time and
  keeps them with their read state in save format 2 (a v1 save gets the mails of its tickets when
  it resumes). The Mail tab lists them newest first, opens one to read, and the tab counts the
  unread ones. Two prototype mails in `first-steps` and `printer-floor2`. A new optional level
  field keeps level format 1 (ADR 0115). The end-to-end tests expect the welcome mail and store a
  save of format version 2.
- M3.10 UI sounds: four sounds generated with Web Audio from recipes of tones (click,
  notification, extra goal, solved), played at `(master × effects)²` on a context that opens with
  the first sound. Buttons, choices and sliders click through a listener on the document; the game
  screen plays the biggest moment of every change in the open ticket. The settings have a Sound
  group with the master, music and effects sliders; the music slider says that music comes later.
  The terminal's bell stays silent (ADR 0113).

## In progress

- ROADMAP M3.12: M3.12a is done; M3.12b (achievements) and M3.12c (promotions) follow.

## Next 3 steps

1. ROADMAP M3.12b: achievements with save format 3, toast and the Personnel file tab.
2. ROADMAP M3.12c: promotions as story moments.
3. ROADMAP M3.13: sandbox free play unlock rules.

## Blockers and open questions

- The owner has not heard the UI sounds yet (Claude cannot listen); their recipes in
  `apps/ui/src/sounds/ui-sounds.ts` may need tuning after the first game on Windows (ADR 0113).
- The start, save slot, new game, settings and game screens, the pause menu, the slot menu and
  dialogs, the terminal, the ticket panel, the inbox, the mail panel, the toasts and the handbook
  have no screenshot tests yet; the screenshot test setup for all screens, languages and the four colour
  schemes (and the two effects, ADR 0112) is ROADMAP M3.15.
- The ranks, the chapters' promotions and the rank names are provisional test content (ADR 0118);
  the story workshop (M4.1) decides them.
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
