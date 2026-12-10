# 0136. The solved stamp and the reward moment

- Status: Accepted
- Date: 2026-12-10
- Supersedes: –

## Context

ROADMAP M4.D3 asks for the game feel of "Gnomefield at Night" (ADR 0133): a "done" stamp on a
solved ticket, XP counting up, a window of the building lighting up, toasts that ease in and small
idle animations, all off with "reduce motion". The package is too large for one step, so it is
split: M4.D3a the stamp, M4.D3b XP counting up and toasts easing in, M4.D3c the building strip
with its lit windows, M4.D3d the remaining idle details.

`DESIGN.md` calls the stamp the signature move: when a ticket is solved, a stamp lands on it, and
solved tickets stay in the list, stamped. Its Motion section defines reward moments (once per
event, at most 700 ms) and the Still Rule ("reduce motion" shows every end state at once). The
mockup `docs/mockups/design-direction.html` draws the stamp in stamp ink on paper rows. The rows
of the inbox are still on the dark panel of the old visual world; they become paper with M4.D4.

Questions: which words the stamp shows, which colour it takes on today's dark rows, when it lands
and when it is simply there, and how the reward moment is switched off.

## Decision

- **The stamp says the ticket's state in words**, with the existing text `ticket.solved`
  ("Solved", "Gelöst"), printed in capitals with tracking (the Stamp Rule of `DESIGN.md`), in
  Inter at the strong weight, inside a 2 px frame (`--border-width-stamp`), 6 degrees askew. The
  capitals come from CSS, so the text itself stays the word. The top bar keeps "Solved"
  with its icon; it is not a stamp.
- **One component, `Stamp`** (`apps/ui/src/tickets/stamp.tsx`), replaces the icon and text of a
  solved ticket in the ticket panel's state line and in the inbox rows (also the "next ticket"
  row). The ticket panel's state line stays a live region, so the stamp's word is announced when
  the ticket is solved.
- **The colour is the colour of success**, `--color-cable-handbook`, until the rows become paper
  in M4.D4; then the stamp moves to a stamp-ink token whose contrast is proven against paper. The
  colour of success already meets its contrast pairs on every surface in every scheme.
- **The stamp lands only when the player watches the ticket being solved**: the ticket panel is
  keyed by its ticket, remembers whether the ticket was solved when it opened, and gives the stamp
  the class `stamp--landing` only if it was not. Reopening a solved ticket, the inbox and the next
  ticket row show the stamp settled.
- **The reward moment** (`stamp-land`): the stamp falls from twice its size and 20 degrees,
  transparent, overshoots slightly and settles at its angle, in `--motion-duration-reward`
  (700 ms) with `--motion-easing-reward`, an exponential ease-out. The animation fills both ways,
  so its end state is the stamp's normal state.
- **"Reduce motion" zeroes `--motion-duration-reward`**, like the other duration tokens, both
  for the game's setting and for the system's setting. A zero-length animation shows its end
  state at once, so the Still Rule holds without a second rule.

## Alternatives considered

- **A new text "Done" / "Erledigt" for the stamp:** the mockup uses it, but the game already
  says "Solved" in the top bar, the inbox's chapter progress and the ticket panel; two words for
  one state would read like two states.
- **Stamp ink (`#1f6b44`) now:** on today's dark rows it has almost no contrast; it belongs on
  paper and comes with M4.D4.
- **Animate the stamp in the inbox too, for the ticket solved last:** the player is in the
  ticket panel when a ticket is solved, so the moment would be played where nobody looks, or
  twice.
- **Detect a new solution with a ref and an effect:** setting state in an effect renders twice,
  and reading a ref during render is against the rules of React's hooks; the state captured when
  the keyed panel mounts says the same with no effect.

## Consequences

- Solved tickets are recognisable at a glance in the inbox, and solving one has its first reward
  moment.
- The approved screenshots of the inbox and of every screen with a solved row change; CI draws
  them (ADR 0125).
- M4.D4 moves the stamp to stamp ink on paper rows; M4.D3b reuses the reward duration for XP
  counting up.
