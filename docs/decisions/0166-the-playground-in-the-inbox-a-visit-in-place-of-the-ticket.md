# 0166. The playground in the inbox, a visit in place of the ticket

- Status: Accepted
- Date: 2026-12-16
- Supersedes: –

## Context

ADR 0165 gave the playground its content, a session without rules that starts fresh on every
visit, and its mode rule (open from the start in Sandbox mode, after the first chapter in Story
mode). ROADMAP M4.8b makes it reachable in the game: an entry in the inbox and a game screen
without ticket, XP or save. The terminal model knew only level sessions, and the game screen was
built around one open ticket, whose progress, hints, sounds and autosaves it follows.

## Decision

- **Entry.** Once `isPlaygroundOpen` holds, the inbox shows a row below the chapters: a terminal
  icon in the handbook's green, the playground's title and "Free practice" (`inbox.playground`).
  While the player visits the playground, this row is the current one (`aria-current`) and gets
  the focus when the inbox appears, like the current ticket's row.
- **A visit in place of the ticket.** Opening the row starts a fresh playground session at the
  game time and shows it in a terminal of its own; the ticket that was open stays the save's
  current ticket and keeps its terminal. The Tickets tab shows the playground's title and intro
  on the clipboard sheet, below the button back to the inbox, without steps, hints, extra goals
  or a stamp. The top bar shows the chapter of the open ticket, as the working day goes on, and
  the playground's title in place of the ticket's; the clock and the career stay. Opening any
  ticket from the inbox ends the visit and goes on in that ticket's terminal where the player
  left it. Every visit starts fresh.
- **Nothing counts.** A visit changes nothing the game keeps: no XP, no hint, no game events, no
  sounds, no autosave; its commands count for no achievement, and its time runs on only in its
  own terminal, so the game time stays where the ticket left it.
- **No hints.** The playground has no ticket, so F1 does nothing there and its key hint is not
  shown. The game command `hint` answers with a game line that there are no hints and that
  `help` lists the commands (`terminal.no-hints`).
- **The terminal model.** `TerminalState.session` is a `TerminalSession`: a `LevelSession` or a
  `PlaygroundSession`, told apart by `isPlaygroundSession`. `submit` runs a level's input with
  `runInput` and the playground's with `runPlaygroundInput`, whose result gets an empty list of
  game events. `levelSessionOf` gives the level session to the developer bench's rule view and
  throws for the playground. The terminal component's `hints` and `hintsShown` are optional.

## Alternatives considered

- **The playground as its own screen from the main menu:** separates it clearly from the game,
  but needs a screen with its own top bar, footer and pause menu, and takes the player out of
  the office; the roadmap places its entry in the inbox.
- **Counting the playground's commands for achievements:** rewards practice, but an achievement
  such as "Less is more" would then cost nothing; ADR 0165 already decided that nothing in the
  playground counts.
- **A generic `TerminalState<Session>`:** keeps the level type for the developer bench without
  a check, but makes every pure function of the terminal model generic for one caller; the bench
  only reads its session once per input.

## Consequences

- The playground is playable: in Sandbox mode from the start, in Story mode after the first
  chapter. A new screenshot scene (`playground`) shows a visit; the inbox's images show the row.
- Story mode opens the playground silently; a toast or mail that announces it is an idea for
  later (ROADMAP ideas).
- The compact layout, the pause menu, the mail, the handbook and the toasts work during a visit
  as during a ticket.
