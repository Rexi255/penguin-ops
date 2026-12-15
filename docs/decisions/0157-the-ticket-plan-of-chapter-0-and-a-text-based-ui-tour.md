# 0157. The ticket plan of chapter 0 and a text-based UI tour

- Status: Accepted
- Date: 2026-12-15
- Supersedes: –

## Context

ROADMAP M4.3 builds chapter 0 "First day": tutorial tickets including a tour of the game screen,
a review ticket and an incident (ADR 0017). `docs/CURRICULUM.md` gives the chapter its commands
(`pwd`, `ls`, `cd`; absolute and relative paths, `~ . ..`; tab completion, history, `help`,
`hint`) and the incident idea "Find the trainer's checklist". `cat` comes only in chapter 1, so
no ticket of chapter 0 may need to read a file. A chapter is one working day from 08:30 to 17:30
(ADR 0150). The levels are written in M4.3c; their ticket plan needed the owner first (M4.3b).

## Decision

The owner agreed on 2026-12-15 to this plan of eight tickets, in this order, recorded in
`docs/CURRICULUM.md`:

1. `first-steps` (main, Kai; the existing ID stays): welcome and the tour of the screen; `pwd`
   and `ls` in the home directory.
2. `welcome-folder` (main, Kai): `cd` into `welcome`, `cd ..` back, `cd` and `~` lead home.
3. `absolute-paths` (main, Kai): absolute paths, `ls /etc`, `cd /var/log`.
4. `long-names` (main, Kai): Kai's long folder names; tab completion instead of typing.
5. `what-did-i-do` (main, Jana): `history` and the arrow keys.
6. `ask-for-help` (side, Kai): the game commands `help` and `hint`.
7. `herbert-folder` (review, Herbert): Herbert looks for "the company folder"; mixed navigation
   with `..`, `.`, relative and absolute paths.
8. `lost-checklist` (incident, Kai): Kai mislaid the checklist of the player's first day
   somewhere below `/tmp/kai/`, in old folders such as `stuff`, `stuff-old` and `misc`; the player
   finds it with `ls` and `cd` alone. Reading it comes the next day with `cat` (chapter 1).

Mails: Herbert welcomes the player when ticket 1 opens, Jana sends the IT department's rules when
ticket 5 opens, and Kai thanks the player after the incident and promises to show how files are
read tomorrow. Bernd does not appear in chapter 0; his traces start in chapter 1.

The tour of the screen is text: the first ticket and Herbert's welcome mail name the ticket, the
terminal, the tabs and the F-keys. There is no guided overlay that highlights parts of the screen.

The exact goals, files and texts are decided while writing the levels (M4.3c), within the rule
types of `docs/LEVEL-AUTHORING.md`; a ticket whose goal cannot be checked with them is changed
there and recorded.

## Alternatives considered

- **A guided overlay tour:** clearer for new players, but a UI work package of its own that would
  delay chapter 0; it stays an idea in `docs/ROADMAP.md`.
- **Fewer, larger tickets:** chapter 0 is the tutorial, and small steps with one new idea each are
  easier for beginners; ADR 0017 aims at 5 to 8 main tickets per chapter.
- **A checklist the player reads at once:** needs `cat`, which chapter 1 teaches.

## Consequences

- M4.3c writes the seven new levels, rewrites `first-steps`, replaces its provisional texts and
  the mail sender "Head of IT", and lists the eight levels in `content/chapters.yaml`.
- The checklist found in the incident can open chapter 1 the next morning.
- The owner had no anecdote for chapter 0 yet; one can still replace a ticket's story in M4.3c.
