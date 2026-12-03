# 0122. Accessibility checks with axe-core in jsdom and in the app window, and a keyboard-only play test

- Status: Accepted
- Date: 2026-12-03
- Supersedes: –

## Context

ROADMAP M3.14 asks for the accessibility basics, automated axe checks and a keyboard-only play
test. ADR 0020 promises that the game is playable with the keyboard alone, with a visible focus,
and the UI rules ask for accessible names, announced dynamic regions and WCAG AA contrast. Before
this work package, axe-core ran only in the Electron end-to-end tests (`apps/desktop/e2e/axe.ts`),
in the start, save slot, new game and game screens, the terminal, the pause menu, the settings and
some of their dialogs. The toasts of achievements, the dossier, an open mail, the slot menu, Sandbox
mode and every state of the new compact layout (ADR 0124) were not checked anywhere.

The Electron tests run only in CI: Electron does not start in a cloud container, and `npm run
check` does not run them. Checks that only CI runs are found late, after a push. jsdom, in which
the UI's Vitest tests run, lays nothing out: it cannot compute colour contrast, and it knows
neither `:focus-visible` nor `inert` (it keeps the attribute but lets the focus in).

An audit of every screen and state in Chromium against the built renderer, with a stub of the
desktop API, in the four colour schemes and at 200 % in the smallest window, found two real
problems, both at large font sizes: a stack of toasts taller than the terminal's area covered the
footer's key hints (axe `target-size`), and the compact layout first had no main landmark while
the side panel covered the terminal (axe `landmark-one-main`). Everything else passed.

## Decision

- **axe-core in jsdom, in `npm run check`.** `apps/ui/src/accessibility.test.tsx` renders the whole
  app with fakes of the desktop's files and runs axe-core (a development dependency of `apps/ui`
  now, MPL-2.0, already allowed for development) with the same rule sets as the end-to-end tests:
  WCAG 2.0, 2.1 and 2.2 A and AA and axe's best practices. It checks every main screen and visible
  state: the start screen, the settings screen in its three categories, the save slot screen, the
  slot menu of a slot with a game and the question before it is deleted, the new game screen with
  and without its problems, the game screen with the terminal's game texts and notices, the ticket
  with hints, the promotion's card, the explanation and the next ticket, the toasts of mail and
  achievements, the Mail tab with a list and an open mail, the Handbook tab with no match and an
  entry, the Dossier tab, the inbox, the pause menu, the settings dialog and its question before a
  new language, a Sandbox game with its Mail tab and its promotion toast, and the compact layout
  with the terminal or the side panel. Only the rule `color-contrast` is off, because jsdom has no
  layout; a test proves that the check finds the violations it is meant to find.
- **Contrast stays with the token tests and the window.** The design token tests check every
  colour pair of every scheme (ADR 0082, ADR 0111); the Electron end-to-end tests run axe-core
  with contrast in the real window.
- **More states in the Electron end-to-end tests.** `apps/desktop/e2e/accessibility.spec.ts` adds
  axe-core in the window for the achievements' toasts, the dossier, an open mail, the slot menu
  and both views of the compact layout at 200 % in 960 × 600 px.
- **Keyboard-only play test.** In jsdom, both languages: from the start screen into a new game
  and through the first two tickets, the promotion's cards, the next ticket offered after solving,
  the side panel's four tabs and back to the terminal, the pause menu and the main menu, with keys
  only. Every step says which element has the focus and fails if the focus is lost or on a hidden
  or inert element. In the window, `apps/desktop/e2e/accessibility.spec.ts` plays the same two
  tickets and checks at every step that the focus shows (`apps/desktop/e2e/focus.ts`): the focused
  element matches `:focus-visible` and has the focus ring, or its card has it for a visually hidden
  radio button, or the terminal's cursor is filled.
- **The focus ring in the stylesheet.** `apps/ui/src/focus-styles.test.ts` checks that the global
  `:focus-visible` rule draws the ring, that the mode cards and choices ring their hidden inputs,
  and that no rule removes an outline except the terminal's cursor, which is filled instead
  (ADR 0101).
- **The fixes.** The toast stack is at most as high as the terminal's area and scrolls inside it,
  so that it never covers the footer. The side panel is the main landmark while it covers the
  terminal in the compact layout (ADR 0124).

## Alternatives considered

- **axe-core only in the Electron end-to-end tests:** they see the real layout and contrast, but
  they run only in CI, so a violation is found after the push, and every state would need the slow
  start of an Electron window.
- **Playwright's Chromium against the built renderer with a stub of the desktop API, as a test
  suite of the repository:** it sees layout, contrast and `:focus-visible`, and it ran well in the
  cloud container during this work package. But `npm run check` would need a browser download, and
  CI would need a new job or a change of a workflow, which the owner has to approve; the stub would
  also be a second desktop API to keep in line. It is a candidate for a later work package.
- **jest-axe or vitest-axe:** small wrappers around axe-core with matchers; a direct call is a few
  lines, and every new dependency needs a license check.
- **Running axe-core on each component in its own test:** whole screens find what only the whole
  page shows (landmarks, the main landmark, one level 1 heading, duplicate IDs), and the app's real
  state changes reach states that fixtures would have to rebuild.

## Consequences

- `npm run check` fails on a structural accessibility violation (names, roles, ARIA, landmarks,
  headings, IDs) in any of these states, on every machine.
- A new screen or state gets an axe check in `accessibility.test.tsx`; one that depends on layout
  or colour also gets one in the end-to-end tests.
- The jsdom tests cannot see layout problems such as the toasts over the footer; those need the
  window, which only CI runs, or a Chromium check by hand in the cloud.
- The screenshot tests of M3.15 can use the same Chromium setup as the audit.
