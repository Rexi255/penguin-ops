# Story bible

> **Status: part 1 of the story workshop done.** The setting and the characters are decided
> ([ADR 0131](decisions/0131-story-workshop-part-1-gnomefield-its-it-team-and-functional-host-names.md)).
> Part 2 of the workshop (ROADMAP M4.1) decides the mystery, the ranks and the running gags;
> until then, entries marked "working idea" are not binding. Read this file before writing any
> player-facing text. Reasons: [ADR 0023](decisions/0023-story-and-tone.md).

## Premise

The player starts as an intern in the two-person IT department of Gnomefield GmbH, a
mid-sized manufacturer of garden gnomes, and grows into an admin by solving tickets. A quiet mystery runs through the chapters.

Working idea for the mystery (part 2 of the workshop): the previous admin, Bernd Klausmann,
left suddenly. His notes are scattered across the servers, and odd things happen in the logs. The player uncovers what happened step by
step, using exactly the skills of each chapter (reading logs, `grep`, `ssh`, checking
permissions). Resolved in chapter 14.

## Tone and humour

- Friendly, relaxed, humorous. Humour comes from real IT life: absurd requests, quirky
  colleagues, ancient hardware, "it worked yesterday".
- The player is never the butt of the joke for making mistakes. Hints are encouraging.
- No time pressure, no threats, no dark themes.
- No real companies, products or people are mocked. Fictional names only.
- German texts address the player with "du"; English texts with "you".
- Keep ticket texts short: the terminal is the main stage.

## Setting

| Item | Value |
|---|---|
| Company name and industry | Gnomefield GmbH, a mid-sized manufacturer of garden gnomes (fictional; checked against real companies on 2026-12-04) |
| Internal domain | `gnomefield.internal` (`.internal` is reserved for private networks) |
| Host names | Purely functional, English, lower case. Servers: function and two digits (`fileserver01`, `web01`, `print01`). Workstations: department, `pc` and two digits (`it-pc03`) |
| Player's workstation (chapters 0–2) | `it-pc03` (`it-pc03.gnomefield.internal`); the office world still uses the prototype's `itdesk` until M4.3 |
| User names | Lower-case first names (`kai`, `jana`); the player's own name is derived as in ADR 0093 |
| In-game OS | Debian 13 (ADR 0004) |
| Calendar | Working idea: chapters as training weeks or months; in-game day shown in the top bar |

## Characters

| Role | Name (user) | Traits |
|---|---|---|
| The player | chosen by the player | Starts as an intern ("Praktikant") in the IT department. |
| Trainer (guides chapter 0, gives the hints) | Kai Brenner (`kai`) | Chaotic all-rounder: can fix anything, finds nothing. His desk is a running gag waiting to happen. Never mean. |
| Colleague in IT | Jana Petersen (`jana`) | Over-correct and orderly: everything documented, labelled and backed up twice. Kai's counterpart; at home in chapter 2 "Tidying up". |
| The predecessor | Bernd Klausmann (`bernd`) | Brilliant loner, the third person in IT until he left suddenly. Built everything alone and documented nothing, except in hidden notes and scripts. His account is still on the servers. Why he left: part 2 of the workshop. |
| Managing director ("Geschäftsführer"), the IT's boss | Herbert Zwerg (`herbert`) | Tech enthusiast without a clue: reads trade magazines, wants "something with AI" and to print the internet. Warm, likes to praise. Sends the management mails. The name stays the same in English; "Zwerg" is a joke for German players. |
| Ticket senders (office staff) | named per ticket | Each gets a name and a line here when their ticket is written (M4.3 to M4.5). |

## Running gags (ideas)

- The coffee machine has an IP address and is the most stable server in the building.
- The boss wants to print "the internet" for a meeting.
- A colleague asks whether the cloud must be switched off when it rains.
- "It's always DNS."
- The printer on the second floor.

## Owner's real-life anecdotes

Collected story material from the owner's own IT experience. Add entries whenever the owner
tells one.

- (none yet)

## Ranks (provisional)

The ranks live in `content/progression.yaml`, their names in the UI catalogs (`ranks.<id>`), and
each chapter in `content/chapters.yaml` names the rank it promotes to (ADR 0118). For now
`first-day` promotes to trainee, `left-behind` to admin and `tidying-up` to senior admin.

| German | English |
|---|---|
| Praktikant | Intern |
| Azubi | Trainee |
| Admin | Admin |
| Senior Admin | Senior Admin |

## Glossary (German ↔ English)

Use these terms consistently in all texts.

| German | English |
|---|---|
| Ticket | ticket |
| Störfall | incident |
| Wiederholungs-Ticket | review ticket |
| Nebenticket | side ticket |
| Posteingang | inbox |
| Mail (plural: Mails) | mail |
| IT-Leitung | Head of IT (provisional mail sender of the prototype levels; Herbert Zwerg from M4.3) |
| Geschäftsführer, Geschäftsführung | managing director, management |
| Praktikant | intern |
| Gartenzwerg | garden gnome |
| IT-Abteilung | IT department |
| Kapitel | chapter |
| Hinweis | hint |
| Tipp (bei typischen Fehlern) | tip |
| Extraziel | extra goal |
| Erfolg | achievement |
| Akte (Tab mit Rang, XP und Erfolgen) | dossier |
| Rang, Beförderung | rank, promotion |
| Handbuch | handbook |
| Spielstand, Speicherplatz | save, save slot |
| Freies Spiel | free play |
| Spielwiese | playground |
| Ausbilder | trainer |
| Einstellungen | settings |
