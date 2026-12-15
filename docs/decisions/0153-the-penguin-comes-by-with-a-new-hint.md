# 0153. The penguin comes by with a new hint

- Status: Accepted
- Date: 2026-12-15
- Supersedes: –

## Context

ROADMAP M4.D7c asks for the penguin as a companion that appears briefly with hints. A hint comes
from F1 (shown and announced by the ticket panel) or from the game command `hint` (also written
and announced in the terminal, ADR 0103, ADR 0123). The penguin is the game's mascot and the
player's photo on the employee badge (ADR 0145). The owner chose a short appearance over a fixed
portrait next to the hints.

## Decision

- **With every new hint of the open ticket** (the ticket's count of shown hints grows, from F1 or
  `hint`), the penguin appears at the bottom right of the terminal's area, inside the bezel: its
  portrait (`Portrait` with the subject `penguin`, medium size) next to a speech bubble of paper
  that names the hint with the existing UI text `ticket.hint` ("Hint 2 of 3", "Hinweis 2 von 3").
- **It stays for `COMPANION_DURATION_MS`** (6 seconds) and goes again; a further hint starts its
  time anew. Opening another ticket sends it away. When every hint is shown, it does not come.
- **It slides up** over the ease-in duration with the state easing; "reduce motion" shows it at
  once, through the motion tokens.
- **It is decoration:** hidden from screen readers, because the ticket panel or the terminal
  already announces the hint, and it takes no clicks, so the terminal under it stays usable.

## Alternatives considered

- **The penguin's portrait in place of the light bulb before every hint in the ticket:** always
  visible and static, but the roadmap asks for a brief appearance.
- **Both:** more changes for little more.
- **A penguin that reads the hint aloud in its bubble:** the full hint would cover the terminal
  and repeat the ticket.

## Consequences

- The screenshots of the hint scene (`game-hint`) show the penguin.
- Later moments (a solved ticket, an incident) can let the penguin come by too.
