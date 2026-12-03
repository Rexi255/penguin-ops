# 0123. A hint of the game command hint is announced only by the terminal

- Status: Accepted
- Date: 2026-12-03
- Supersedes: –

## Context

A hint can be asked for in two ways (ADR 0098, ADR 0103): F1 or its key hint shows it in the
ticket panel only, and the game command `hint` writes it into the terminal and also shows it in the
ticket panel. The terminal's output is a log, a polite live region, and the ticket panel's list of
hints was a polite live region too. So a screen reader heard a hint of `hint` twice, once from each
region. ADR 0103 left to ROADMAP M3.14 which of the two stays quiet.

## Decision

- **The terminal announces a hint of `hint`.** The player typed the command in the terminal and
  hears its answer there, like the output of every other command. The ticket panel stays quiet
  about that hint, but shows it as before.
- **The ticket panel announces a hint of F1.** F1 writes nothing into the terminal, so the panel is
  the only place that can announce it.
- **How.** The visible list of hints is no live region any more. Next to it, the ticket panel has
  a visually hidden polite live region (`.ticket__hint-announcement`) that is always present and
  holds the newest hint with its label ("Hint 2 of 3") while the game screen says that the panel
  asked for it (`announceHint`). The game screen keeps who asked for the latest hint: F1 and its
  key hint set it to the panel, a `hint-requested` event of the terminal sets it to the terminal,
  which empties the region. Emptying a live region is not announced, and the next F1 fills it with
  a new text, which is.

## Alternatives considered

- **The ticket panel announces, the terminal's hint line is excluded from its log:** the player
  would hear the panel's text while typing in the terminal, and the terminal's log would need an
  exception for one kind of line.
- **Switching the list's `aria-live` to `off` for a hint of `hint`:** screen readers decide at
  different times whether a change of a live region is announced, so a change of the attribute in
  the same update as the new hint is not reliable; a region whose content changes only when it
  should be heard is.
- **Announcing both, as before:** the same text twice in a row slows the player down, and the
  second one interrupts the next command's output.

## Consequences

- After F1 shows the last hint, an F1 that finds no new hint announces nothing; after `hint`
  quieted the region, F1 announces the newest hint again, which answers the key.
- The terminal's log stays the only live region of the terminal; no exception for game texts is
  needed.
