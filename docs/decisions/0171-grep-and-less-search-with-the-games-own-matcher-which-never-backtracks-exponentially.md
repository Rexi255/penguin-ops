# 0171. grep and less search with the game's own matcher, which never backtracks exponentially

- Status: Accepted
- Date: 2026-12-17
- Supersedes: [0064](0064-grep-3-11-with-gnu-patterns-translated-into-javascript-regular-expressions.md)
  (only the matching of translated patterns)

## Context

ADR 0064 translates grep's patterns into JavaScript regular expressions, and the pager of `less`
(ADR 0149) searches with the same translation. JavaScript's RegExp backtracks: a pattern with a
nested repetition takes exponential time on a line that almost matches. The code review of
2026-12-17 measured `grep -E '([a-z]+ ?)+:'` on a normal sentence of 47 characters at 44 seconds,
and `(.*)*x` or `(a{1,1000}){1,1000}c` at more than 40 seconds. GNU grep answers these at once,
because it matches with a DFA. The engine runs synchronously in the renderer, so the game froze,
and Ctrl+C could not stop it. Chapter 2 teaches grep, and trying out patterns is what a learner
does there.

The engine stays pure and synchronous (ADR 0006): no worker, no real time, no timers.

## Decision

- **A tree instead of JavaScript source.** `grep-pattern.ts` keeps its parser, its messages and
  its warnings, but builds a `RegexNode` tree (sequence, alternation, repetition with `min` and
  `max`, numbered group, back-reference, assertion, single character) instead of a JavaScript
  source string. A single character is still a JavaScript class such as `[^a-c]` or
  `[\p{L}\p{N}_]`, tested with a RegExp of one character and the flags `u` or `iu`, so classes
  and case folding under `-i` behave as before.
- **The game's matcher.** The new `regex.ts` compiles a tree into a program of instructions
  (character, split, jump, assertion, capture, back-reference, match); a repetition repeats its
  body in the program. A program without back-references runs on a Pike VM, which follows all
  paths at once: its steps grow with the program's length times the line's length, never
  exponentially. It finds the leftmost match with JavaScript's priorities, so it finds the
  matches the old RegExp found. A program with back-references (`\1` to `\9`) is not regular and
  runs on a backtracking matcher with JavaScript's rules, as glibc's regexec backtracks for them.
- **A budget instead of a clock.** Both matchers count their steps against a `MatchBudget` of
  `MATCH_STEP_LIMIT` (20 million) steps per command or pager search, which takes well under a
  second; a program may have at most `MAX_PROGRAM_SIZE` (100,000) instructions. A pattern or
  search beyond either is too complex: grep stops the input with the game notice
  `complex-pattern-not-simulated` after the lines it printed, and the pager shows the game notice
  `complex-pattern` on its prompt line until the next key. Both texts are in the UI catalogs.
- **`-w` and `-x`** become assertions around the tree (`no-word-before`, `no-word-after`,
  `line-start`, `line-end`), and `grep -F` builds a tree of literal characters.
- Everything else of ADR 0064 stays: the parser, the messages and warnings of regcomp and dfa,
  and the word characters.

## Alternatives considered

- **Run the engine in a Web Worker with a time limit:** catches every slow input, not only
  patterns, and Ctrl+C could end it. But every input would become asynchronous across the
  terminal model, the developer bench and the play tests, the whole world would be copied to the
  worker and back for every input, and whether a worker loads from a `file://` page in the
  packaged app on Windows and inside a claude.ai artifact (ADR 0168) is uncertain. It treats the
  symptom; GNU grep itself is fast on these patterns.
- **A linear-time regex library such as a port of RE2:** a new dependency with a license check,
  no back-references (grep has them), and its own syntax, so the translation would have to target
  yet another dialect.
- **Reject dangerous patterns by their shape (nested repetitions):** refuses patterns GNU grep
  handles at once, such as `([a-z]+ ?)+:`, and misses others.
- **V8's flag for a linear fallback engine:** experimental, not available in the browser version,
  and without back-references or Unicode classes.

## Consequences

- The game no longer freezes on a search pattern; the worst case is a notice after well under a
  second. Patterns with back-references can still need many steps, but the budget ends them.
- The matches are the same as before; the tests of the patterns now run on the new matcher, and
  a test compares its leftmost matches with JavaScript's on a table of patterns and lines.
- `(a{1,1000}){1,1000}` and similar nested intervals, which JavaScript happened to answer, are
  now too complex. GNU grep's behaviour for them is not verified (M6).
- A later `grep -o` or `--color` (ROADMAP ideas) needs POSIX's leftmost-longest match, which the
  Pike VM can give with a change of its priorities.
