# 0164. The achievements and extra goals of chapters 0 to 2

- Status: Accepted
- Date: 2026-12-16
- Supersedes: –

## Context

The five achievements of ADR 0119 were provisional test content, and only four tickets had extra
goals. M4.6 decides both for version 0.1, now that chapters 0 to 2 have their 25 tickets
(ADR 0157, ADR 0162, ADR 0163). The conditions of the achievements stay those of ADR 0119:
tickets solved, extra goals reached, chapters completed, XP and a command used. Like the ticket
plans of chapters 1 and 2, this was decided without the owner and stays open for review.

## Decision

- **Twelve achievements**, in the order the Dossier lists them, so that they unlock roughly from
  top to bottom while the player works through the three chapters:

  | ID | Condition | Title (en / de) |
  |---|---|---|
  | `first-ticket` | 1 ticket solved | First ticket closed / Erstes Ticket erledigt |
  | `settled-in` | 1 chapter completed | Settled in / Angekommen |
  | `on-the-record` | `history` used | On the record / Zu Protokoll |
  | `not-a-pet` | `cat` used | Not a pet / Kein Haustier |
  | `less-is-more` | `less` used | Less is more / Weniger ist mehr |
  | `routine` | 10 tickets solved | Routine / Routine |
  | `above-and-beyond` | 2 extra goals | Above and beyond / Mehr als verlangt |
  | `half-a-kilo` | 500 XP | Half a kilo of XP / Ein Pfund XP |
  | `getting-the-hang` | 2 chapters completed | Getting the hang of it / Eingearbeitet |
  | `gold-star` | 5 extra goals | Gold star / Fleißsternchen |
  | `a-kilo` | 1000 XP | A kilo of XP / Ein Kilo XP |
  | `clean-desk` | 3 chapters completed | Clean desk / Aufgeräumter Schreibtisch |

  The five IDs of ADR 0119 stay, because saves store them.
- **Eight extra goals**, each worth 20 XP except `disk-full`'s 50, each a sensible bonus that its
  ticket mentions: `empty-folders` (`archive` with `rmdir -p`), `project-folders` (a README),
  `switch-backup` (the second switch's config), `disk-full` (the current log kept), and new:
  `hidden-files` (read Bernd's script), `inventory-count` (the header line), `quarter-reports`
  (the second quarter too) and `newsletter-subscribers` (the first subscriber). Five extra goals
  for "Gold star" leave room to miss some.
- The frozen test content of the UI tests (ADR 0159) lists the same achievements in the same
  order, so that the UI texts fit; the new ones have conditions that its five levels never meet.

## Alternatives considered

- **An achievement per chapter with its own condition:** the conditions know only how many
  chapters are completed, not which; "chapters completed" gives the same moments.
- **Achievements for every command:** they would unlock with every new ticket and lose their
  meaning; three commands with a story (`history`, `cat`, `less`) are enough.

## Consequences

- The Dossier lists twelve achievements; completing chapter 2 unlocks "Clean desk" together with
  the promotion.
- New conditions, such as a rule on a level ("found the hidden note"), stay an idea of the
  roadmap.
