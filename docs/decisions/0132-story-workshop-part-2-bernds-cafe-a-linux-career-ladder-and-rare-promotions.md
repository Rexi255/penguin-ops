# 0132. Story workshop part 2: Bernd's café, a Linux career ladder and rare promotions

- Status: Accepted
- Date: 2026-12-04
- Supersedes: [0118](0118-ranks-from-content-progression-yaml-promotions-at-the-end-of-a-chapter-and-xp-derived-from-the-tickets.md)
  (only the ranks and promotions of the prototype content)

## Context

Part 1 of the story workshop (ADR 0131) decided the company, the IT team and the host names. It
left the predecessor mystery, the ranks and promotions, the running gags and the owner's
anecdotes to part 2 (ROADMAP M4.1). ADR 0118 built the ranks framework with four provisional
ranks (intern, trainee, admin, senior admin) and let every prototype chapter promote the player,
so that the framework could be shown; it left the real ranks and the promoting chapters to the
workshop.

`docs/CURRICULUM.md` plans 15 chapters, with chapter 14 as the finale that solves the mystery.
In the workshop the owner said that the game should grow far beyond that: about 50 chapters are
the rough target for version 1.0.

## Decision

- **Why Bernd left.** Bernd Klausmann built and ran everything alone for years, documented
  nothing, burned out and quit to open a café. He is not a villain and nothing dark happened.
  The mystery is relaxed and a little reflective.
- **His traces.** Two kinds of traces are fixed: a login greeting he left behind, which
  sometimes changes and gives hints, and an old cron job that still tidies folders at night,
  so that files vanish and nobody knows why. Further traces are added when chapters are
  written.
- **No resolution yet.** When and how the player learns that Bernd runs a café, and whether
  the player ever meets him, is not decided; it comes well after chapter 14. Chapter 14 is no
  longer a finale and no longer solves the mystery.
- **Ranks.** Six ranks with a Linux focus, from the lowest to the highest:

  | ID | German | English |
  |---|---|---|
  | `intern` | Praktikant | Intern |
  | `trainee` | Azubi | Trainee |
  | `junior-linux-admin` | Junior Linux-Admin | Junior Linux Admin |
  | `linux-admin` | Linux-Admin | Linux Admin |
  | `senior-linux-admin` | Senior Linux-Admin | Senior Linux Admin |
  | `lead-linux-engineer` | Lead Linux Engineer | Lead Linux Engineer |

- **Rare promotions.** Promotions are rare story moments: after the start, one about every 10
  to 20 chapters. Completing chapter 2 "Tidying up" promotes the intern to trainee, so that
  version 0.1 ends with a promotion; chapters 0 and 1 promote nobody. The promotion to junior
  Linux admin comes at about chapter 20; the exact chapters of the later promotions are decided
  when those chapters are planned.
- **Running gags.** Fixed: the coffee machine with an IP address, the most stable server in the
  building; "It's always DNS."; the printer on the second floor, which is always broken. Herbert
  wanting to print "the internet" appears only very rarely, because it wears off quickly. The
  cloud-and-rain question stays an idea.
- **Anecdotes.** The owner adds real-life anecdotes later; `docs/STORY.md` collects them.

## Alternatives considered

- **Bernd's handover as a deliberate scavenger hunt:** fun, but makes him a puzzle master
  instead of a colleague the player can understand.
- **Bernd still secretly in the building, or a gnome-related secret:** more slapstick or more of
  a thriller than the calm tone of ADR 0023 wants.
- **Four ranks, or one promotion per chapter:** four ranks leave too few moments for about 50
  chapters, and a promotion per chapter makes promotions cheap and needs made-up rank names.
- **The trainee promotion after chapter 0:** a promotion on the first day comes too soon; the
  owner wants version 0.1 to end with it.
- **A rank ladder ending in "Root" or in a manager's title:** the owner preferred a realistic
  Linux career.
- **Deciding the ending now:** with about 50 chapters planned, an ending at chapter 14 would come
  too early, and the later chapters are not planned yet.

## Consequences

- `content/progression.yaml` lists the six ranks, and the UI catalogs name them. The prototype
  chapters `left-behind` and `tidying-up` no longer promote to the provisional ranks admin and
  senior admin, and their promotion texts are removed.
- For now `first-day` still promotes to trainee with the provisional text from the "Head of IT".
  M4.3 moves that promotion to `tidying-up` and rewrites its text, because M4.3 rewrites the
  texts of chapters 0 to 2 and the tests and screenshots built on them anyway. M4.3 also fixes
  the new-game text that says the player starts as a trainee.
- `docs/CURRICULUM.md` no longer calls chapter 14 a finale; planning the chapters beyond it is
  later work.
- The game has no login greeting yet; it becomes an engine addition when a chapter needs it.
