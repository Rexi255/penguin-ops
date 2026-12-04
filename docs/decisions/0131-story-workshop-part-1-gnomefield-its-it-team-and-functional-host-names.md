# 0131. Story workshop part 1: Gnomefield, its IT team and functional host names

- Status: Accepted
- Date: 2026-12-04
- Supersedes: –

## Context

ADR 0023 set the story frame: everyday IT in a company, the player starts as an intern, and a
quiet mystery about a predecessor who left suddenly. It left the company, the characters and the
host names to a story workshop with the owner (ROADMAP M4.1). Until then the five prototype
levels use provisional names: the host `itdesk`, the mail senders "Head of IT" and "Office, 2nd
floor". Chapters 0–2 (M4.3 to M4.5) need fixed names before their tickets are written, or every
text would have to be rewritten later.

The workshop is split in two sessions. This record holds part 1: the company, its network names
and the characters. Part 2 decides the predecessor mystery, the ranks and promotions, the
running gags and the owner's anecdotes.

Constraints: everything inside the simulated Linux world is English (`CLAUDE.md`), so the
company name appears in an English domain; fictional names only, no real companies (ADR 0023).

## Decision

The owner chose, from proposals in the workshop:

- **Company:** Gnomefield GmbH, a mid-sized manufacturer of garden gnomes. The name is an
  English invented name so that the domain reads naturally. A web search on 2026-12-04 found no
  company of that name; "Gnomeworks" was dropped because a real Gnomeworks LLC exists.
- **Internal domain:** `gnomefield.internal`. ICANN reserved `.internal` for private networks
  in 2024, so the game shows current good practice.
- **Host names:** purely functional. Servers are named by their function and a two-digit number
  (`fileserver01`, `web01`, `print01`); workstations by department, `pc` and a two-digit number
  (`it-pc03`). The player's workstation in chapters 0–2 is `it-pc03`
  (`it-pc03.gnomefield.internal`); it replaces the provisional `itdesk`.
- **Player's role:** the player starts as an intern ("Praktikant"), as in ADR 0023.
- **IT team:** two people at the start of the game, because the third one left:
  - Kai Brenner (user `kai`), the trainer who guides chapter 0 and gives the hints. A chaotic
    all-rounder: he can fix anything and find nothing.
  - Jana Petersen (user `jana`), the colleague. Over-correct and orderly: everything documented,
    labelled and backed up twice. Kai's counterpart.
- **The predecessor:** Bernd Klausmann (user `bernd`), a brilliant loner who built everything
  alone and documented nothing, except in hidden notes and scripts. His account is still on the
  servers. Why he left is part 2.
- **Management:** the IT reports directly to the managing director ("Geschäftsführer") Herbert
  Zwerg (user `herbert`), a tech enthusiast without a clue who wants "something with AI", but is
  warm and likes to praise. He sends the management mails instead of the provisional "Head of
  IT". His name stays the same in English; "Zwerg" (German for dwarf or gnome) is a joke for
  German players.
- **User names** of characters are their first names in lower case.
- Office staff who send tickets get their names when their tickets are written (M4.3 to M4.5)
  and are added to `docs/STORY.md` then.

`docs/STORY.md` records these values in its Setting and Characters sections and the new
glossary terms.

## Alternatives considered

- **Other industries (coffee roastery, logistics, municipal utilities):** the garden gnome
  manufacturer gives the most room for humour while keeping typical mid-sized company IT.
- **A family name as company name ("Habermann GmbH") or a German pun ("Zwergenwerk"):** the
  owner preferred an English invented name; a German pun would put German into the domain.
- **`.lan` or `.local`:** `.lan` is not reserved, and `.local` collides with mDNS. `.local`
  stays an idea for a DNS lesson in chapter 9.
- **Functional names with legacy hosts named by the predecessor, or penguin species as host
  names:** the owner chose purely functional names, as taught in the apprenticeship.
- **Trainee instead of intern:** the owner kept the intern start from ADR 0023.
- **A larger IT team, or the trainer as head of IT:** fewer characters are easier to remember,
  and a managing director without a clue gives more humour than a second IT person.

## Consequences

- M4.3 renames the host `itdesk` to `it-pc03`, adds the accounts of the characters to the
  worlds where the story needs them, and replaces the provisional mail senders. Until then the
  five prototype levels keep their provisional names.
- Once a base world contains `kai`, `jana`, `bernd` or `herbert`, these names are reserved for
  the player (ADR 0093), and a save that uses one of them is locked (ADR 0106). No version has
  been released yet, so no player's save is affected.
- Part 2 of the workshop (mystery, ranks and promotions, running gags, anecdotes) is still open;
  ROADMAP M4.1 is done after it.
