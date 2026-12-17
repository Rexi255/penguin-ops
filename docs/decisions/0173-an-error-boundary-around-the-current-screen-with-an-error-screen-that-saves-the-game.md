# 0173. An error boundary around the current screen, with an error screen that saves the game

- Status: Accepted
- Date: 2026-12-17
- Supersedes: –

## Context

The code review of 2026-12-17 found that the app had no React error boundary. React unmounts the
whole tree after an error that no boundary catches, so any exception while a screen is drawn, or
in one of its effects, left an empty window: no message, no way back, and the progress since the
last autosave depended on the close guard (ADR 0106). The game is played by learners who should
never meet a blank window.

## Decision

- **Where.** `ScreenErrorBoundary` (`apps/ui/src/screens/error-screen.tsx`) wraps the current
  screen inside the app root, below the texts and the sounds, so that the error screen speaks the
  player's language and the app root keeps its state. It catches what React lets a boundary catch:
  errors while a screen is drawn and in its effects, not in event handlers (an input that fails
  is the terminal's, ADR 0172).
- **What happens.** The boundary logs the error and the component stack to the console and
  reports it to the app root, which saves the game being played, as a save keeps it after its
  last reported change, and puts it into its slot.
- **What the player sees.** The error screen, in the look of the question before an action that
  cannot be undone (ADR 0106): an `alertdialog` with the title "Something went wrong", what
  happened, that the game is saved up to its last change, and the button "Main menu", which has
  the focus. It leads to the start screen and starts the boundary again with a new key, so the
  next screen is drawn afresh. The texts are in the UI catalogs in both languages.
- **Tests.** Unit tests of the boundary and the screen in both languages, a test of the app with a
  game screen that throws (save, main menu, the next failure caught again), axe-core on the error
  screen, and the screenshot scene `error` in both languages and every colour scheme. The scene
  reaches the error screen with a desktop stub that sends a version React cannot draw.

## Alternatives considered

- **A boundary around the whole app:** catches the app root's own errors too, but its fallback
  would have neither the texts in the player's language nor the game to save; the app root's own
  code is small and tested.
- **Reload the page after an error:** loses what the player sees and may fail again at once in a
  loop; the error screen lets the player choose.
- **One boundary per panel of the game screen:** the terminal could live on while a panel failed,
  but a half-working game screen is harder to explain, and each panel would need its own fallback.

## Consequences

- A failing screen no longer leaves an empty window; the player keeps the game and can go on.
- The error screen has no way to report the error from the game; the console holds it for a bug
  report.
- The screenshot scene relies on a desktop stub that breaks the preload contract on purpose; it
  exists only in the test workspace.
