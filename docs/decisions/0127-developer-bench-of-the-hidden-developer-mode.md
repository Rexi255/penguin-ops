# 0127. Developer bench of the hidden developer mode

- Status: Accepted
- Date: 2026-12-04
- Supersedes: –

## Context

ADR 0015 plans a hidden developer mode for reviews: jump to any level or step, auto-play
reference solutions, show the check rules live and switch the language during a ticket. It is
turned on by a start flag or a key combination and disabled in release builds, guarded by a test.
ADR 0079 built its API in `packages/gameplay` (`levelSetup`, `startAtStep`, `autoPlay`,
`inspectRules`); ROADMAP M3.16 asks for its UI.

Open questions were how the mode is turned on and kept out of what players install, where its UI
lives (inside the game screen or on a screen of its own), how a reference solution is shown, where
`inspectRules` gets the output of the last input, and whether its texts and screens follow the
rules for player-facing UI (catalog texts in both languages, screenshot tests).

## Decision

**Turning it on.** The main process turns the developer mode on only when the app is not packaged
(`app.isPackaged` is false) and was started with the switch `--developer-mode`
(`isDeveloperModeOn` in `apps/desktop/src/main/developer-mode.ts`). It reports the result as
`developerMode` in `AppInfo`; the renderer cannot turn it on by itself. `npm run dev:developer`
starts the development build with the switch. No key combination: a switch keeps the mode out of
reach of every player, including players of a build from source who press keys by chance.

**Guard.** A unit test proves that a packaged app ignores the switch. The end-to-end test
`developer-mode.spec.ts` starts both the built app and the packaged app with the switch: the built
app reports the mode and offers it in the main menu, the packaged app does not. CI runs both
projects on Windows and Linux.

**The developer bench.** In the developer mode, the main menu has an entry "Developer mode" before
Quit that opens a screen of its own, the developer bench (`apps/ui/src/developer/`). It plays any
level of the content without a save game and without the rules of a game mode: a row of controls
(level, step, language, player, Restart, solution, Auto-play, Next hint, Main menu), then the
ticket panel, the terminal and the rules. Every change of level, step or player starts the ticket
again (`startAtStep`); a new language starts it again from its checkpoint with what it reached,
as the game does (`resumeTicket`). The players are the two reference players of the content tests
(`REFERENCE_PLAYERS`), so a review can check that no rule depends on the user name.

**Auto-play in the terminal.** The bench plays a reference solution by typing each of its lines
into the terminal model and pressing Enter (`insertText`, `submit`), so the screen shows the
prompts, the input, the output, the notices and the ticket's messages exactly as a player sees
them, and the ticket's progress follows the game events of every line. Like `autoPlay`, it plays
every line on the terminal as it is, also after the ticket is solved, and rejects a solution
number the level does not have. An input line the developer left is dropped as by Ctrl+C. Solutions
are played at the terminal's default width of 80 columns.

**Rules live.** The rules panel shows `inspectRules` after every input: the goal or each step with
its status, each tip with whether it was shown, each extra goal with whether it was reached, every
rule as the level file writes it with "holds" or "fails", the rules inside `all`, `any` and `not`
below it, and the output of the last input as the rules saw it. For this, `runInput` returns that
output (`InputResult.output`), and the terminal model keeps it (`TerminalState.output`).

**Texts and tests.** The bench is not player-facing: its own labels are English and not in the UI
catalogs, and it has no screenshot tests, because release builds never show it. The ticket and the
terminal on the bench speak the chosen language with the game's catalogs. Component tests in
jsdom, an axe-core check and an end-to-end test in the built app cover it.

## Alternatives considered

- **Developer controls inside the game screen:** reviews would see the real layout, but a jump to a
  level of a closed chapter breaks the rules of Story mode, and the jumps would be written into a
  save game. The game screen is already the largest component; a screen of its own reuses the
  ticket panel and the terminal without touching the game's state.
- **A key combination in the game:** ADR 0015 allows it, but it would put the developer mode into
  every build a player can start.
- **A renderer build without the developer mode for release:** the packaged app ships the same
  renderer bundle as the built app of the end-to-end tests; a second build would mean that the
  end-to-end tests no longer test what players get. The main process decides instead.
- **Showing the results of `autoPlay` as a list:** the bench would need a second way of drawing
  terminal output; typing the lines into the terminal shows them as the player sees them.
- **Keeping the last output in the level session:** ADR 0079 rejected it for the session that save
  games use; the result of `runInput` and the terminal's state already describe the last input.
- **German labels in the UI catalogs:** both catalogs would carry about thirty texts that no player
  ever sees.

## Consequences

- Reviews of a level start with `npm run dev:developer`; `docs/LEVEL-AUTHORING.md` says so.
- The bench shows the rules but cannot edit a level; a changed level needs a restart of the
  development build, which reloads the content.
- `autoPlay` stays the API for tests and tools without a terminal, such as the play test of
  ROADMAP M3.17.
- A packaged build never has the developer mode, so a review on an installed game is a normal
  game.
