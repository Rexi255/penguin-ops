# 0182. Starting a ticket again from its last completed step

- Status: Accepted
- Date: 2026-12-22
- Supersedes: –

## Context

The playthrough of M5.6a showed that a player who deletes or overwrites a file a ticket needs is
stuck until the game is loaded again: loading resumes the ticket at its checkpoint (ADR 0106), but
nothing in the game offers that. The game promises that there is no failure, only hints. The owner
chose to add a way to start a ticket again before v0.1; Claude chose the details below.

## Decision

- **A button in the Tickets tab.** "Start again" stands at the end of the row with "Back to the
  inbox", for solved and unsolved tickets. The playground has none, because every visit starts
  fresh (ADR 0166).
- **A question first.** The button opens the modal alert dialog of ADR 0106 over the paused game.
  Cancel has the focus and Esc cancels; both leave the terminal as it is and give the focus back to
  the button.
- **The same as loading the game.** The ticket resumes with `resumeTicket` from the record a save
  would keep: the files go back to the last completed step, or to the start of a ticket without
  one, in a new, empty terminal with the focus.
- **Nothing earned is lost.** Completed steps, the solved state, extra goals, XP, achievements,
  mails and shown hints stay. Tips go away and may be shown again (`restartProgress`).
- **No change of the save format.** The game time runs on, and restarting plays no sound.

## Alternatives considered

- **Back to the very beginning, with the steps open again:** makes the player repeat work, and a
  solved ticket would need a state "solved, but being played again" in the save format.
- **Only for unsolved tickets:** an extra goal can still be reached after solving, and a deleted
  file blocks it just the same.
- **An entry in the pause menu:** keeps the ticket panel quieter, but a stuck player looks at the
  ticket, not at the menu.
- **No question:** faster, but a click by mistake would throw away the player's files.

## Consequences

- A deleted file never blocks a ticket any more.
- Shift+Tab from the terminal reaches "Start again" before "Back to the inbox", one stop more than
  before.
- A solved ticket without steps goes back to its start with the stamp still on it, as after loading
  the game.
