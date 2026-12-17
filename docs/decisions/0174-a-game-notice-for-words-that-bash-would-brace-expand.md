# 0174. A game notice for words that bash would brace-expand

- Status: Accepted
- Date: 2026-12-17
- Supersedes: [0046](0046-shell-word-expansion.md) (only brace expansion)

## Context

ADR 0046 left brace expansion out and kept braces as ordinary text, as bash does with `set +B`.
The code review of 2026-12-17 pointed out that this pretends to work: `mkdir {a,b}` created one
folder named `{a,b}` and `cp notes.txt{,.bak}` a file named `notes.txt{,.bak}`, without a word
from the game, while every tutorial the player reads elsewhere expects two folders and a backup.
The engine's own rule says that what the game does not simulate never pretends to work and gives
a game notice instead (ADR 0007). The owner asked for the notice.

A full brace expansion stays out for the reasons of ADR 0046: it is a step of its own with
sequences, nesting, padding and increments, and no chapter up to v0.1 needs it.

## Decision

- **Detection.** `wouldBraceExpand` (`packages/engine/src/braces.ts`) tells from a word's parts
  whether bash 5.2 would brace-expand it, following `braces.c`: an unquoted `{` with its matching
  unquoted `}` (braces nest) whose text holds an unquoted comma outside nested braces, or is a
  sequence expression `x..y` or `x..y..incr` with integers as `legal_number` reads them or single
  ASCII letters. Quoted braces and commas, braces after a backslash, and the results of tildes
  and parameters (`${HOME}`) do not count. A brace expression that does not expand is ordinary
  text, while one nested in it may expand (`{a{b,c}}`).
- **Where.** `expandWords` checks every word of a command line and every redirection target
  before it expands it; a word bash would brace-expand stops the input with the "unsupported"
  event `brace-expansion` at the word, like `$$`. Assignment values are never brace-expanded,
  as in bash, so `x={a,b}` still stores `{a,b}`.
- **What the player reads.** The notice says that brace expansion is not simulated yet, and how
  to go on: write each word out (`mkdir a b`), or quote the braces (`'{a,b}'`) to mean them as
  text. Both languages are in the UI catalogs.
- Braces that bash keeps (`{}`, `{a}`, `x{`, `{1..b}`) stay ordinary text as before. Details that
  could not be checked against a real bash (`{+1..3}`, a negative increment, `{A..z}`, an
  overflowing number, non-ASCII letters, a fourth `..`) are marked `@differential` for M6.

## Alternatives considered

- **Simulate brace expansion fully:** the most helpful, but the larger work package ADR 0046
  described; it stays in the ROADMAP ideas, and this detection is its first part.
- **Keep braces as text (ADR 0046):** quiet and wrong for every player who learned `{a,b}`
  elsewhere.
- **A notice for any brace:** would stop `find -exec {} \;` and `echo {}` later, which bash runs
  unchanged, and would itself pretend that bash expands them.

## Consequences

- `mkdir {a,b}` and `cp f{,.bak}` stop with a notice instead of creating oddly named files.
- A later full brace expansion replaces the notice with the real expansion; `wouldBraceExpand`
  marks where it has to run.
