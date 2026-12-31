# 0194. The ticket plan of chapter 4

- Status: Accepted
- Date: 2026-12-31
- Supersedes: –

## Context

Chapter 4 "Pipes and redirection" teaches `|`, `>`, `>>`, `2>`, `/dev/null` and `tee`, and its incident is
a log analysis: which IP address hammers the server (docs/CURRICULUM.md)? Chapter 3 left out pipes on
purpose and promised them for "tomorrow" (ADR 0193). As in chapters 1 to 3, the plan was written without
a workshop, because the owner asked to simply go on, and stays open for review.

## Decision

Chapter 4 is the fifth working day, Friday. Its ten tickets:

| # | Level ID | Kind | Sender | Content |
|---|---|---|---|---|
| 1 | `server-room-week` | main | Jana | The door list of a whole week, unsorted: `sort` and `uniq -c` in the first pipe; a ranking with `sort -nr` as an extra goal |
| 2 | `printer-again` | main | Kai | The last three errors of the print server: `grep` and `tail`, and why their order matters |
| 3 | `chart-poster` | main | Herbert | The charts of chapter 3 go into a file: `>`; the first three as an extra goal |
| 4 | `weekly-report` | main | Jana | The errors of two logs go to the end of a report that Jana has begun: `>>` |
| 5 | `cable-plan` | main | Kai | A search of the whole computer without its error messages: `2> /dev/null`; the messages in a file as an extra goal |
| 6 | `server-room-list` | main | Jana | A list on the screen and in a file: `tee`; `tee -a` as an extra goal |
| 7 | `weekly-orders` | main | Herbert | How often each gnome was ordered: `cut`, `sort` and `uniq -c` |
| 8 | `kais-files` | side | Kai | How many files are in `/tmp/kai`: `find` and `wc -l` |
| 9 | `one-newsletter-list` | review | Herbert | Two lists become one, sorted and without repetitions, in a file |
| 10 | `intranet-down` | incident | Kai | Count the requests per address in the log of `web01`, find the device, save the evidence |

- **The incident repeats ticket 7:** the player builds `cut | sort | uniq -c` once in peace, before it
  matters.
- **The classic mistake is harmless:** `>` instead of `>>` destroys Jana's part of the report, and a tip
  shows the way back to her backup. A ticket never becomes unsolvable (ADR 0017).
- **Rules check results:** the output or the content of a file, never the signs that were typed. Whoever
  writes a file and then shows it with `cat` has solved the ticket about `tee`, too; its explanation and
  a tip show the shorter way.
- **`>>` without `echo`:** the ticket adds the output of `grep`, because the curriculum introduces `echo`
  in chapter 5.
- **The handbook gets one entry, `tee`:** it knows only commands, so this entry also explains `|`, `>`,
  `>>` and `2>` in short.
- **No promotion:** the next one comes at about chapter 20 (ADR 0132).

## Alternatives considered

- **Handbook entries for signs of the shell:** useful for `|`, `>` and `*`, but it changes the format of
  the handbook, its check and its panel. It is a work package of its own (ROADMAP ideas).
- **The coffee machine as the culprit:** it was the punchline of chapter 3 already and is planned for
  chapter 7, so it is only a suspect here.
- **Wait for a workshop with the owner:** see ADR 0162; texts can still change after the review, only the
  level IDs are fixed.

## Consequences

- The game has 45 tickets in chapters 0 to 4; the chapter map has a fifth floor.
- The approved images of the chapter map and the inbox are out of date until they are updated on Linux.
- The owner reviews the plan, the texts and the entry of `tee`.
