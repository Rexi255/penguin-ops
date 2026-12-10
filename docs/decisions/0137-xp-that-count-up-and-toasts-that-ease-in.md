# 0137. XP that count up and toasts that ease in

- Status: Accepted
- Date: 2026-12-10
- Supersedes: –

## Context

ROADMAP M4.D3b is the second part of the game feel (ADR 0136): XP counting up and toasts that
ease in. ADR 0133 replaced the One Motion Rule of the label-tape world with a motion grammar of
three kinds: reward moments (at most about 700 ms; the stamp, XP, a light, a promotion), ease-ins
of toasts and panels (at most about 420 ms, exponential ease-out, from a state that is already
readable) and idle loops inside illustrations. The toasts of ADR 0116 still printed out from left
to right at the label maker's linear speed, and the XP in the top bar changed at once.

A CSS animation cannot count a number; the XP need a few lines of script. The script must follow
"reduce motion" exactly as the CSS does: the game's setting, or the system's setting when the
game's setting is "system" (ADR 0110).

## Decision

- **XP count up in the top bar.** `useCountUp` (`apps/ui/src/career/count-up.ts`) shows a
  number that climbs from the old value to the new one on animation frames, with an exponential
  ease-out, and ends exactly on the new value. A number that falls (another game) or a first
  value changes at once. A new target in the middle of a count continues from the value shown.
- **The duration comes from the token.** At the moment the XP grow, the hook reads
  `--motion-duration-reward` from the document's root (`motionDuration`). "Reduce motion" zeroes
  that token for both the game's and the system's setting, so the new value appears at once
  without a second rule in script. Outside a browser, and wherever the token is not a duration,
  the duration is 0.
- **The XP stay one text.** The top bar is not a live region (ADR 0118), so screen readers hear
  the XP only when they read the bar; the count is short, and the bar shows the final value
  after it. No second, hidden copy of the number is added.
- **Toasts ease in** (`toast-ease-in`): from half a cell below their place into it, fully
  opaque from the first frame, in the new token `--motion-duration-ease-in` (420 ms) with the
  exponential ease-out of states. The text is readable at its full contrast from the first frame.
  "Reduce motion" zeroes the token.
- **Accessibility checks see end states.** The end-to-end tests run with motion, so their axe-core
  helper waits until every finite animation (reward moments, ease-ins) has ended before it checks
  the page; idle loops are not waited for. A frame in the middle of a stamp fading in is not a
  state the player reads.
- **The promotion's tape keeps printing out** with `toast-print` and `--motion-duration-print`
  until the promotion becomes its own full-screen moment in M4.D6.

## Alternatives considered

- **Read "reduce motion" from the settings and `matchMedia` in the hook:** it would duplicate the
  rule of `tokens.css` in script, and the two could disagree. The token is the single source.
- **Count with CSS `@property` and a counter:** the number would be drawn by CSS, not text, and
  could not be formatted per language with intl-messageformat.
- **Count with timers of the game clock:** the UI's animation frames are the right clock for a
  drawing; the game clock is for the game's own time, and the engine stays free of real time.
- **Keep the toasts printing out:** ADR 0133's grammar asks for ease-ins; a print-out reads the
  toast's text letter column by letter column, which is slower to read.

## Consequences

- Solving a ticket now has two reward moments at once: the stamp lands in the ticket and the XP
  count up in the top bar.
- The screenshot tests run with "reduce motion", so their images do not change; the unit tests of
  `useCountUp` drive the frames with fake timers.
- M4.D3c lights a window of the building in the same moment; M4.D6 replaces the promotion's
  print-out.
