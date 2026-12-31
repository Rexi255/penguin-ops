# Status

_Last updated: 2026-12-31_

## Recently completed

- M7.2 Chapter 4 "Pipes and redirection" (ADR 0194): ten tickets on `|`, `>`, `>>`, `2>`, `/dev/null` and
  `tee`, the handbook entry of `tee`, and tests of their tips; play-tested on the bench in both languages.
- M7.1 Chapter 3 "Search and find" (ADR 0193): ten tickets on `grep`, `find`, `sort`, `uniq` and `cut`,
  their handbook entries, and tests of their tips; play-tested on the bench in both languages.
- M6.2e Readonly variables (ADR 0192): `readonly`, `declare -r`, `local -r`, and bash's errors wherever a
  command would change one.
- M6.2d Options of the file commands: `ls -F`, `-p` and their long forms, `cp` and `mv` with `-n` and `-u`
  (`--update=…`), `mkdir -m`; checked against the sources of coreutils 9.7 in Debian.
- M6.2b Shell expansions (ADR 0191): `{a,b}`, `{1..5}`, `$'…'`, and the operators of `${…}` such as
  `${name:-default}` and `${file%.txt}`.

## In progress

The release of `v0.1.0`: the owner checks the draft on GitHub, installs it once on Windows and
publishes it.

## Next 3 steps

1. Publish the draft release of `v0.1.0` (the owner).
2. ROADMAP M5.6b, the owner's own playthrough: set aside by the owner on 2026-12-22, until they
   feel like it.
3. ROADMAP M8, `nano` and chapter 5 "Editing files": split it into small packages first. M6.2c, colours
   in the terminal, and M6.3, a recording of a real Debian 13, wait for the owner.

## Blockers and open questions

- The ticket plans and the texts of chapters 3 and 4 (ADR 0193, ADR 0194) and their handbook entries were
  written without a workshop and need the owner's review.
- Chapters 3 and 4 add floors to the chapter map and chapters to the inbox: the approved images of the
  screenshot tests that show them are out of date, and CI's job "Styleguide" is red because of them. Update
  them with `npm run screenshots:update` in the next cloud session (Linux only), or from the artifact
  `browser-test-results` of the CI run, after the owner has seen the before/after images.
  The scene `chapter-map-new` also failed because it counted two locked floors; it counts four since M7.2.
- M6.3 needs the owner: `npm run differential:record -- --script differential.sh` writes a script that a
  normal user runs on a Debian 13 machine; its output is imported with `-- --import` (ADR 0189).
- `grep --color` gives a notice, because the terminal shows no colours (ADR 0190). Whether it should, and
  how, is a visual decision of the owner (M6.2c).
- ADR 0191 replaces the notice of ADR 0174, whose status line does not say so yet; changes to accepted
  records need the owner's OK.
- `CLAUDE.md` does not list `npm run differential:record` yet; changes to it need the owner's OK.
- The curriculum teaches `sudo` in chapter 6, but the player gets it only at about chapter 20 (ADR
  0188): decide before chapter 6 is planned.
- The messages of the account commands, `su` and `sudo` come from memory (ADR 0188), and their help texts
  were written without the owner's review.
- `sh` scripts run like bash with dash's messages; rare messages and the layout of `type FUNCTION`
  come from memory (ADR 0187).
- Most outputs of the new commands (ADR 0185) come from memory and were not compared with a real
  Debian 13; their help texts were written without the owner's review.
- A full mutation run (ADR 0176) no longer ends since M5.10: 67,000 mutants instead of 15,000, and
  12,000 static ones among them need all 7,144 tests each, hundreds of hours in total. A run with
  `--ignoreStatic` would still take about nine hours on the owner's laptop. `v0.1.0` is therefore
  released without the run ADR 0177 asks for, an exception; how later releases handle it needs a
  decision record.
- CI was enabled again on 2026-12-23 for M5.7. Whether it is paused again after the release (ADR
  0183) is the owner's decision.
- The new tips and examples of M5.6a were written without the owner's review.
- The layout at 200 % font size and a test of the AppArmor profile on a real Ubuntu are not worth
  more work (the owner, 2026-12-22).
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
- The playground's practice files and intro (ADR 0165) and its place in the inbox (ADR 0166) were
  made without the owner's review. Commands run there count for no achievement; Story mode opens
  it silently after chapter 0.
- The browser version (ADR 0168) is built and published by hand; CI neither builds nor tests it,
  and it ships no third-party notices (ROADMAP ideas).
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
- The new small icons (ADR 0181) have not been seen in the title bar and taskbar of an installed
  game on Windows yet.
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
  staying with the pause menu, and the limit of 90 cells.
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
