# 0184. Mails and achievements carry the time of the working day

- Status: Accepted
- Date: 2026-12-22
- Supersedes: the time stamps of [0115](0115-mail-as-level-data-with-a-trigger-delivered-by-the-game-and-kept-with-its-read-state-in-save-format-2.md) and [0119](0119-achievements-in-content-progression-yaml-unlocked-and-kept-in-save-format-3-with-toasts-and-a-dossier-tab.md)

## Context

A mail and an achievement kept the shell's game clock, which moves one second per input and so
stays at Monday 08:00, while the clock in the top bar (ADR 0150) shows the chapter's working day.
Both times stood on the screen and contradicted each other.

## Decision

- `workdayTime(chapters, level, solved)` gives what the clock in the top bar shows as a time: the
  working day of the ticket's chapter, from the game's first Monday on, with the next week after
  five chapters. New mails and achievements are stamped with it for the open ticket. A mail for a
  solved ticket arrives after the clock moved on for it.
- When a save is fitted to newer content, what it lacks is stamped with the time of its current
  ticket.
- A save may hold stamps later than its game time, so the check against it is gone. The format
  version stays: every older save is still valid.

## Alternatives considered

- **Moving the shell's game clock to the working day:** file times would jump, and going back to an
  earlier ticket would turn the clock back.
- **Computing the times when they are shown:** the order in which tickets were solved is not in the
  save.

## Consequences

- Stamps made before this change keep their Monday 08:00.
- A ticket of an earlier chapter that is solved later stamps the earlier day, as the clock shows it.
