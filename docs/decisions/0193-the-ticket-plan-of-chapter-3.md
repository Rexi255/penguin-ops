# 0193. The ticket plan of chapter 3

- Status: Accepted
- Date: 2026-12-30
- Supersedes: –

## Context

Chapter 3 "Search and find" teaches `grep`, `find`, `sort`, `uniq` and `cut`, and its incident is
the company presentation that somebody moved "accidentally" (docs/CURRICULUM.md). Pipes come only in
chapter 4. As in chapters 1 and 2 (ADR 0162, ADR 0163), the plan was written without a workshop,
because the owner asked to continue without questions, and stays open for review.

## Decision

Chapter 3 is the fourth working day, Thursday: after Jana tidied up, nobody finds anything. Its ten
tickets:

| # | Level ID | Kind | Sender | Content |
|---|---|---|---|---|
| 1 | `room-list` | main | Kai | `grep` finds Olga's line in the staff list |
| 2 | `scanner-errors` | main | Jana | `grep -i` and `-c` count the errors that the scanners spell in three ways; `-n` as an extra goal |
| 3 | `coffee-monitoring` | main | Kai | `grep -r` finds Bernd's file that has the coffee machine checked every ten seconds |
| 4 | `label-printer` | main | Kai | `find -name` finds a file below `/tmp/kai`, `cp` brings it home; `-type d` as an extra goal |
| 5 | `best-sellers` | main | Herbert | `sort -n` and `-r` put the gnomes in the order of their sales; `-k 2` as an extra goal |
| 6 | `server-room-door` | main | Jana | `uniq -c` counts who opened the server room, in a list that Jana has sorted already |
| 7 | `device-labels` | main | Jana | `cut -d , -f 1,3` takes two columns of the inventory from chapter 1 |
| 8 | `bernds-comments` | side | Kai | `grep -v` leaves out Bernd's comments in a config file |
| 9 | `gnome-of-the-year` | review | Herbert | `grep -c` counts votes, `find` finds the photo of the winner |
| 10 | `lost-presentation` | incident | Jana | `find` the company presentation, `grep` the log for who moved it, `mv` it back |

- **No pipes:** every ticket is solved with one command at a time. `uniq` therefore gets a list that
  is sorted already, and the explanation says that chapter 4 shows how to do both in one line.
- **Rules check the output:** none of the commands changes a file, so the rules look for the lines
  that the answer needs and, where the whole file would contain them too, for a line that must be
  missing. `cat` alone solves no ticket.
- **No promotion:** the next one comes at about chapter 20 (ADR 0132).
- **Options such as `-name` in the handbook:** the handbook's format accepts a word behind one dash,
  as `find` uses it. Its check now runs every option with an empty input, because `grep -i TEXT`
  would wait for one.

## Alternatives considered

- **Teach the pipe together with `sort` and `uniq`:** `sort | uniq -c` is how both are used, but the
  curriculum gives pipes a chapter of their own, and one new idea per ticket is enough.
- **Wait for a workshop with the owner:** see ADR 0162; texts can still change after the review, only
  the level IDs are fixed.

## Consequences

- The game has 35 tickets in chapters 0 to 3; the chapter map has a fourth floor.
- Chapter 4 can build on these files: the sorted list, the logs and the sales.
- The owner reviews the plan, the texts and the five new entries of the handbook.
