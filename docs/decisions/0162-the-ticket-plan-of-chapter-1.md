# 0162. The ticket plan of chapter 1

- Status: Accepted
- Date: 2026-12-16
- Supersedes: –

## Context

Chapter 1 "What others left behind" teaches reading files: `cat`, `less`, `head`, `tail`, `wc`,
hidden files with `ls -a` and the details of `ls -l` (docs/CURRICULUM.md). Until now it held only
the prototype's ticket `printer-floor2`. The ticket plan of chapter 0 was agreed with the owner in
a workshop (ADR 0157); the owner asked to continue the roadmap overnight without questions, so
this plan was written without the workshop and stays open for the owner's review.

Two constraints shape the tickets. Rules never look at translated text (ADR 0011), so a ticket
about reading checks a language-neutral token that the file shows (an IP address, a room number,
a host name), or what the player does with what they read. And the pager's text is no output for
the rules (ADR 0149), so a ticket about `less` checks where the player goes after reading.

## Decision

Chapter 1 is the second working day, Tuesday, and follows the traces of Bernd, the predecessor
(ADR 0132). Its nine tickets:

| # | Level ID | Kind | Sender | Content |
|---|---|---|---|---|
| 1 | `badge-office` | main | Kai | Read yesterday's checklist with `cat`: which room is the badge office in (`0.12`)? |
| 2 | `printer-floor2` | main | (office) | The prototype's printer ticket: Bernd's handover names the file with the printer's IP address |
| 3 | `bernds-notes` | main | Jana | Bernd's long notes in `less` name the folder of the switch configs that work, `switches/known-good`; the player changes into it |
| 4 | `backup-log` | main | Jana | `head` and `tail` on `/var/log/backup.log`: the backup to `nas02` failed last night |
| 5 | `inventory-count` | main | Jana | `wc -l` counts the 42 lines of Bernd's inventory |
| 6 | `hidden-files` | main | Kai | `ls -a` finds Bernd's hidden folder `.scripts` with the script that still tidies `/srv/it/tmp` every night |
| 7 | `whose-folder` | side | Kai | `ls -l` shows which scanner folder belongs to `jana` |
| 8 | `newsletter-subscribers` | review | Herbert | How many read Herbert's newsletter (`wc -l`), and who signed up last (`tail`)? |
| 9 | `handover` | incident | Kai | Bernd's handover in three parts: a hidden file, the last line of his log, the first line of his readme |

Herbert thanks the player by mail after the incident and announces the tidying up of chapter 2.
Bernd's files live in `/srv/it/bernd/`, because his home stays private (ADR 0154).

## Alternatives considered

- **Wait for a workshop with the owner:** the owner asked to continue without questions; the
  texts can still change after the review, and the level IDs are stable from now on.
- **Check a `less` ticket by output:** the pager's text is not output (ADR 0149), and a rule on
  the pager would check the command, not what the player understood.

## Consequences

- Chapter 1 has nine tickets; together with chapter 0's eight and chapter 2's three, version 0.1
  has twenty tickets so far, and M4.5 adds the rest of chapter 2.
- The places and the servers of the handover (`fileserver01`, `print01`, `web01`, `nas01`,
  `nas02`) are recorded in docs/STORY.md.
- The owner reviews the plan and the texts; changes to texts need no new decision record.
