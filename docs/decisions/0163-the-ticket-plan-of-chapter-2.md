# 0163. The ticket plan of chapter 2

- Status: Accepted
- Date: 2026-12-16
- Supersedes: –

## Context

Chapter 2 "Tidying up" teaches changing files: `mkdir`, `touch`, `cp`, `mv`, `rm`, `rmdir` and
the globs `*`, `?` and `[ ]` (docs/CURRICULUM.md). It held the prototype's three tickets
`project-folders`, `switch-backup` and the incident `disk-full`. Completing it promotes the
intern to trainee (ADR 0132). Like chapter 1 (ADR 0162), the plan was written without a workshop,
because the owner asked to continue overnight without questions, and stays open for review.

## Decision

Chapter 2 is the third working day, Wednesday: Jana's day of tidying up. Its eight tickets:

| # | Level ID | Kind | Sender | Content |
|---|---|---|---|---|
| 1 | `project-folders` | main | (marketing) | The prototype's ticket: `mkdir` and `touch` for the relaunch |
| 2 | `empty-folders` | main | Jana | `rmdir` removes Bernd's empty project folders; `rmdir -p` as an extra goal |
| 3 | `switch-backup` | main | Jana | The prototype's ticket: `cp` the switch config, `mv` the firmware |
| 4 | `sort-scans` | main | Jana | `mv` with the glob `*`: the scanner's PDFs and JPGs into their folders |
| 5 | `quarter-reports` | main | Jana | `cp` with the globs `?` and `[1-3]`: the reports of the first quarter |
| 6 | `rename-files` | side | Kai | `mv` renames Kai's folder from chapter 0, `rm -r` deletes the old `v2` |
| 7 | `herbert-desktop` | review | Herbert | `mkdir`, `mv`, `rm` and globs on Herbert's desktop folder |
| 8 | `disk-full` | incident | – | The prototype's incident: `rm` the old logs, keep the current one |

Every ticket that deletes stays solvable after a mistake: a tip shows the way back, or the goal
does not depend on what was lost. The explanation of `disk-full` now shows `rm -v` instead of
`rm -i`, which the game does not simulate.

## Alternatives considered

- **Wait for a workshop with the owner:** see ADR 0162; texts can still change after the review.
- **More tickets with `touch`:** `touch` is a small command, and `project-folders` and the tip of
  `herbert-desktop` already use it.

## Consequences

- Version 0.1 has 25 tickets in chapters 0 to 2, within the 25 to 30 of the MVP.
- The handbook needs an entry for `rmdir`, which the chapter teaches.
