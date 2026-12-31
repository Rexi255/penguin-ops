# Story bible

> **Status: story workshop done.** The setting and the characters
> ([ADR 0131](decisions/0131-story-workshop-part-1-gnomefield-its-it-team-and-functional-host-names.md)),
> the mystery, the ranks and the running gags
> ([ADR 0132](decisions/0132-story-workshop-part-2-bernds-cafe-a-linux-career-ladder-and-rare-promotions.md)) are decided.
> Entries marked "working idea" or "open" are not binding. Read this file before writing any
> player-facing text. Reasons: [ADR 0023](decisions/0023-story-and-tone.md).

## Premise

The player starts as an intern in the two-person IT department of Gnomefield GmbH, a
mid-sized manufacturer of garden gnomes, and grows into an admin by solving tickets. A quiet mystery runs through the chapters.

The mystery: the previous admin, Bernd Klausmann, left suddenly. The player uncovers what
happened step by step, using exactly the skills of each chapter (reading logs, `grep`, `ssh`,
checking permissions).

- **What really happened** (the player learns it only late): Bernd built and ran everything
  alone for years, documented nothing, burned out and quit to open a café. He is not a villain
  and nothing dark happened; the mystery is relaxed and a little reflective.
- **His traces:** a login greeting he left behind, which sometimes changes and gives hints, and
  an old cron job that still tidies folders at night, so that files vanish and nobody knows why.
  More traces (hidden notes, scripts) are added when chapters are written.
- **Open:** when and how the player finds out about the café, and whether the player ever meets
  Bernd. It comes well after chapter 14; the game aims at about 50 chapters for version 1.0.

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
| Player's workstation (chapters 0–4) | `it-pc03` (`it-pc03.gnomefield.internal`), the office world's host; the accounts `bernd`, `kai`, `jana` and `herbert` are on it, with private homes (ADR 0154). Herbert insists on an account on every computer, even if he never logs in |
| User names | Lower-case first names (`kai`, `jana`); the player's own name is derived as in ADR 0093 |
| Company folder | `/srv/company` on `it-pc03`, with the newsletter, the party photos and the letter templates; Herbert calls it "the company folder" and has no idea where `/srv` is (chapter 0, `herbert-folder`) |
| Jana's rules of the IT department | Every change gets a ticket; everything goes on record; a backup before deleting, then a second one; labels on everything; the coffee machine is not a server (chapter 0, `what-did-i-do`) |
| IT share | `/srv/it` on `it-pc03`: Bernd's folder `bernd/` (his notes, the switch configs in `switches/known-good`, his hidden `.scripts/cleanup.sh` that still empties `/srv/it/tmp` every night, his hidden handover), the inventory `inventory.csv` and the scanner's folders `scans/scan-01` to `scan-04` (chapter 1) |
| Added to the company folder in chapter 3 | The staff list `staff.txt` (departments and rooms), `sales/gnomes-2025.txt` (the night watch sells best, the tax advisor worst; Herbert loves the tax advisor), the votes for the gnome of the year and `presentations/` |
| Added to the IT share in chapter 3 | Bernd's `monitoring/hosts.conf`, which checks the coffee machine every ten seconds, his commented `print01.conf`, and `doors/server-room.txt`, the list of who opened the server room (Herbert goes there for the quiet and the cool air) |
| Added in chapter 4 | On the IT share: the door list of a whole week (Herbert leads and has brought a chair), Jana's backup of the weekly report in `reports/`, `addresses.csv` (which device has which IP address; Herbert's is `management-pc01`, `10.0.3.77`) and a copy of the log of `web01`. In the company folder: the orders of the week and the newsletter's two sign-up lists. Kai's cable plan is in `/opt/kai/important/really-important` |
| Servers named in Bernd's handover | `fileserver01` (all shares, backed up to `nas01` and the unreliable `nas02`), `print01` (every printer; restart it on Mondays), `web01` (the intranet, which still says 2019) |
| Herbert's desktop folder | `~/desktop`, "a cry for help" (Jana): the catalogue `gnome-catalog-2026.pdf` and its copies, newsletter drafts (chapter 2) |
| Badge office | Room `0.12` on the ground floor |
| Playground | Kai set it up for the player: `it-pc03` without tickets, with practice files in `~/practice/` (logs, an inventory list, scans and quarter reports, a hidden settings file, a file name with spaces). Nothing counts and nothing breaks there; it starts fresh on every visit (ADR 0165) |
| In-game OS | Debian 13 (ADR 0004) |
| Calendar | Working idea: chapters as training weeks or months; in-game day shown in the top bar |

## Characters

| Role | Name (user) | Traits |
|---|---|---|
| The player | chosen by the player | Starts as an intern ("Praktikant") in the IT department. |
| Trainer (guides chapter 0, gives the hints) | Kai Brenner (`kai`) | Chaotic all-rounder: can fix anything, finds nothing. His desk is a running gag waiting to happen. Never mean. |
| Colleague in IT | Jana Petersen (`jana`) | Over-correct and orderly: everything documented, labelled and backed up twice. Kai's counterpart; at home in chapter 2 "Tidying up". |
| The predecessor | Bernd Klausmann (`bernd`) | Brilliant loner, the third person in IT until he left suddenly. Built everything alone and documented nothing, except in hidden notes and scripts. His account is still on the servers. He burned out and opened a café (see Premise). |
| Managing director ("Geschäftsführer"), the IT's boss | Herbert Zwerg (`herbert`) | Tech enthusiast without a clue: reads trade magazines, wants "something with AI" and to print the internet. Warm, likes to praise. Sends the management mails. The name stays the same in English; "Zwerg" is a joke for German players. |
| Ticket senders (office staff) | named per ticket | Each gets a name and a line here when their ticket is written (M4.3 to M4.5). |

The game draws portraits of Kai, Jana and Herbert (ADR 0144): Kai with messy red hair, a blue
hoodie and a pencil behind his ear; Jana with a neat dark bun, glasses and a green cardigan;
Herbert bald with a white fringe and moustache, in a suit with an amber tie. Levels name them as
senders with `kai`, `jana` and `herbert`.

## Running gags

Fixed:

- The coffee machine has an IP address, `10.0.4.2` on its sticker, and is the most stable server
  in the building.
- "It's always DNS." Kai says it about every problem, and now and then he is right.
- The printer on the second floor is always broken, whatever anyone does.
- Herbert wants to print "the internet" for a meeting. Use it only very rarely: it wears off
  quickly.

Ideas:

- A colleague asks whether the cloud must be switched off when it rains.
- Herbert puts important files in a folder called `safe-place` and forgets where it is (chapter 3's
  incident `lost-presentation`, ADR 0193).
- The tax advisor, the gnome that nobody buys except Herbert and Piet from accounting (chapters 3
  and 4).
- Herbert's chair in the server room, the only quiet place in the building (chapter 4, ADR 0194).
- Kai keeps his things in `/tmp/kai/`, in folders such as `stuff`, `stuff-old` and `misc`; the
  checklist of the player's first day got lost there, in `stuff-old/new` of all places
  (chapter 0's incident `lost-checklist`, ADR 0157).
- Kai names his versions like `onboarding-documents-2026-final-v2` and `...-final-v3`, so
  nobody types them by hand; tab completion was made for him (chapter 0, `long-names`).

## Owner's real-life anecdotes

Collected story material from the owner's own IT experience. Add entries whenever the owner
tells one.

- (none yet)

## Ranks

The ranks live in `content/progression.yaml`, their names in the UI catalogs (`ranks.<id>`), and
a chapter in `content/chapters.yaml` may name the rank it promotes to (ADR 0118, [ADR 0132](decisions/0132-story-workshop-part-2-bernds-cafe-a-linux-career-ladder-and-rare-promotions.md)).
A realistic Linux career:

| ID | German | English |
|---|---|---|
| `intern` | Praktikant | Intern |
| `trainee` | Azubi | Trainee |
| `junior-linux-admin` | Junior Linux-Admin | Junior Linux Admin |
| `linux-admin` | Linux-Admin | Linux Admin |
| `senior-linux-admin` | Senior Linux-Admin | Senior Linux Admin |
| `lead-linux-engineer` | Lead Linux Engineer | Lead Linux Engineer |

Promotions are rare story moments: about one every 10 to 20 chapters. Completing chapter 2
"Tidying up" promotes the intern to trainee, so that version 0.1 ends with a promotion; the
promotion to junior Linux admin comes at about chapter 20, and the later ones are placed when
their chapters are planned. With the promotion to junior Linux admin the player may use `sudo`, without
a password; before it, `sudo` refuses like on a real system ([ADR 0188](decisions/0188-accounts-sudo-from-a-promotion-on-and-su.md)). Until M4.3 the prototype's `first-day` still promotes to trainee.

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
