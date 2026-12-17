# 0175. The game screen's state and effects in hooks of their own

- Status: Accepted
- Date: 2026-12-17
- Supersedes: –

## Context

`apps/ui/src/screens/game-screen.tsx` grew with every milestone of M3 and M4: the code review of
2026-12-17 counted one function component of about 975 lines with 19 `useState`, 12 `useEffect`,
29 `useRef` and 26 `useCallback`. Mail, achievements, toasts, the promotion, the penguin, the
sounds, the autosave, the menus, the focus targets and the keys were interleaved, several
`latest…` refs mirrored state for callbacks, and the order of the effects carried meaning that
nothing named: the ticket's sound must be decided before a new mail or achievement chooses its
own, and toasts must arrive in the order promotion, mail, achievement. The owner asked to split
it.

## Decision

- **Hooks by concern** in `apps/ui/src/screens/game/`, each with a header that names its ADR:
  `useCompanion` (the penguin, ADR 0153), `useTicketSound` (ADR 0113), `usePromotion`
  (ADR 0120), `useMail` (ADR 0115), `useAchievements` (the commands used and the achievements,
  ADR 0119), `useGameReport` (the progress for the autosave, ADR 0106), `useArrivalToasts` (a
  toast for each new mail or achievement, ADR 0116), `usePendingFocus` (where the focus goes
  after the next render), `useGameMenu` and `useFocusAfterMenu` (the pause menu, the settings,
  the promotion card and the chapter map, and the focus they give back), and `useGameKeys` (Esc,
  F1, F2, F3).
- **Components** for parts of the markup that need no state of the screen: `GameFooter` (the key
  hints and the save alert), `GuideWords` and `PlaygroundGuideWords`, and the pure function
  `nextTicketOffer`.
- **What stays.** `GameScreen` keeps what ties the parts together: the tickets' progress, the
  open ticket and its terminals, the playground's visits, the tabs and the compact layout, the
  callbacks that change several of them, and the markup of the frame. It has no effect of its
  own; its layout effects stay.
- **Order.** `GameScreen` calls the hooks with effects in the order the effects had before, so
  React runs them in the same order: the penguin, the ticket's sound, the promotion, the mail's
  delivery, the achievements, the report, the toasts of mails, then of achievements, the pending
  focus, the focus after a menu, the keys. A comment at the calls says why the order matters.
- The behaviour does not change; the tests of the game screen, the app, axe-core and the
  screenshot scenes stay as they are and pass. One ref that nothing read (the menu key hint's)
  is gone.

## Alternatives considered

- **A reducer for the whole game state:** one place for every change, but the terminals, the
  focus and the timers are effects, not state transitions; it would be a rewrite rather than a
  split, with a larger risk for the same tests.
- **A context per concern:** helps when deep children need the state; the game screen passes
  its parts to its direct children, so props stay simpler.
- **Leave it:** every change of the game screen kept costing a read of a thousand lines.

## Consequences

- `game-screen.tsx` is about 400 lines shorter (1,300 to about 900, much of the rest its header
  and markup), and each concern can be read, changed and reviewed alone.
- A new effect must be placed in the order on purpose; the comment at the hook calls names it.
- The hooks are tested through the game screen's tests; a hook that grows logic of its own gets
  unit tests of its own.
