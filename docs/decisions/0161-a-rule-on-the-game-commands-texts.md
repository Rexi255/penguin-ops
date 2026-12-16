# 0161. A rule on the game commands' texts

- Status: Accepted
- Date: 2026-12-16
- Supersedes: –

## Context

Ticket 6 of chapter 0, `ask-for-help` (ADR 0157), teaches the game commands `help` and `hint`
(ADR 0103). A check rule has to tell that the player ran them, but none of the rule types can:
their texts are the game's own, in the player's language, so they are not terminal output
(`terminalOutput` leaves them out), and rules never look at the typed command line or at
translated text (ADR 0011, ADR 0067). The engine already reports them as structured events
(`game-output` with the kinds `help`, `help-topic`, `help-unknown` and `hint`), which are the
same in every language.

## Decision

- A new rule type `game_output: <kind>` holds when the last input showed the text of a game
  command of that kind: `help` (the overview), `help-topic` (the description of a command),
  `help-unknown` (a name the game does not know) or `hint`. A game command that stopped with a
  game notice, for example in a pipe, showed no text and does not count.
- The engine's `RuleContext` gets an optional list `gameOutput` of these kinds, which
  `gameOutputKinds` takes from the events of an input; without it a `game_output` rule holds
  nothing. The level session passes it to every rule, and the developer bench shows it like the
  output (ADR 0127).
- The content schema accepts the same four kinds as the engine (`GAME_OUTPUT_KINDS`); a test
  makes sure that both agree, as for the other rules.
- The rule is an optional addition, so the level format stays at version 1 (ADR 0115).

## Alternatives considered

- **A rule on the commands used (`command_used: help`):** it would look at what the player
  typed instead of what happened, which ADR 0011 avoids, and it would also count a `help` that
  stopped in a pipe.
- **Check something else in the ticket and only mention `help` and `hint` in its text:** the
  ticket would not teach what it is about, and a player could solve it without ever trying them.
- **Make `help` write English terminal output that rules can see:** its texts are translated on
  purpose (ADR 0103).

## Consequences

- Levels can check that the player asked the game for help, in every language.
- The rule vocabulary has one more type, documented in `docs/LEVEL-AUTHORING.md` and in the
  generated JSON Schema.
