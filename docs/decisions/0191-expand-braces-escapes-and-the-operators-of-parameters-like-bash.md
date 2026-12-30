# 0191. Expand braces, escapes and the operators of parameters like bash

- Status: Accepted
- Date: 2026-12-30
- Supersedes: –

## Context

ADR 0046 left out brace expansion and the operators of `${…}`, and ADR 0174 gave words such as `{a,b}` a
game notice. Since ADR 0187 the shell runs scripts, in which `${1:-default}`, `${file%.txt}` and
`{1..5}` are everyday tools, and the comparison with real programs (ADR 0189) listed them as missing.

## Decision

- **Brace expansion** (`braces.ts`) makes several words of one before all other expansions, following
  `braces.c`: lists, nesting, and sequences of integers or letters with padding and increment. This
  replaces the notice of ADR 0174; the rules for which braces count are still its rules. The words that
  braces made are ordinary words: `export dir=~/{a,b}` keeps the tilde, as in bash.
- **`$'…'`** (`ansi-c.ts`) becomes quoted text with the escapes of `ansicstr`. `$"…"` is the same as `"…"`,
  which is what bash does without a translation.
- **Operators of `${…}`:** `${#x}`, `${!x}`, `:-`, `:=`, `:?`, `:+` and their forms without the colon, `#`,
  `##`, `%`, `%%`, `/`, `//`, `/#`, `/%`, `:offset:length`, `^`, `^^`, `,` and `,,`, also for `$@` and `$*`.
  `parameter-syntax.ts` reads the operator, the lexer its operands, `expand.ts` expands them, and
  `parameter-operations.ts` changes the text. An `&` in a replacement stands for the match.
- **Errors** are bash's own, such as `x: parameter null or not set` and `${a b}: bad substitution`; they end
  the input.
- **Limits:** braces and replacements that make more text than `MAX_TEXT_LENGTH` stop the input with
  `large-text` (ADR 0172). Patterns are matched by following all ways at once, and one command may take
  five million steps, about 0.3 seconds; after that comes the new notice `complex-pattern`.
- **Still not simulated:** arrays (`${a[0]}`), transformations (`${x@Q}`), lists of names (`${!x*}`) and
  `$'…'` with bytes that are no UTF-8 text. They keep a notice.
- **Evidence:** the behaviour was measured first, with about 160 cases in Git Bash.

## Alternatives considered

- **Only `${x:-y}` and brace lists:** less code, but the player would meet the notice at the next line of
  almost any script.
- **Translate patterns to JavaScript's regular expressions:** shorter, but some patterns would take
  exponential time, which the game cannot stop.

## Consequences

- Levels can teach `mkdir -p site/{css,js}` and `cp file{,.bak}`.
- The recordings come from bash 5.3, not from Debian 13's 5.2.37; M6.3 checks them again.
