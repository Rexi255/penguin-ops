# 0148. wc after coreutils 9.7

- Status: Accepted
- Date: 2026-12-15
- Supersedes: –

## Context

ROADMAP M4.2 lists `wc` among the engine additions for chapters 0–2: chapter 1 "What others left
behind" teaches it next to `cat`, `less`, `head` and `tail` (`docs/CURRICULUM.md`). It was in the
list of real commands the game does not simulate (ADR 0130). Simulated commands follow coreutils
9.7 of Debian 13 in its UTF-8 locale (ADR 0004, ADR 0053).

## Decision

- **`wc` follows `src/wc.c` of coreutils 9.7.** It counts each file operand, standard input for
  `-` and without operands. `-l`, `-w`, `-m`, `-c` and `-L` (and their long names) choose the
  counts, which appear in the order lines, words, characters, bytes, widest line; without a
  choice it writes lines, words and bytes. The name follows the counts, shell-quoted only when it
  holds a newline; standard input without operands has no name.
- **The width of the numbers** follows `compute_number_width`: one input with one count gets
  width 1; otherwise the number of digits of the summed size of the regular files, at least 7
  when an input is a pipe, the terminal or a directory. A file that `wc` cannot open still counts
  for the width if stat(2) finds it. Standard input redirected from a file is a regular file.
- **Counting** follows wc.c's multibyte loop: a newline ends a line; newline, carriage return
  and form feed end a line's width for `-L`; a tab advances to the next multiple of 8; a word is a
  run of printable characters between white space (glibc's `iswspace` and wc.c's non-breaking
  spaces U+00A0, U+2007, U+202F, U+2060); characters that are not printable neither start nor end
  a word and take no width; other characters take their terminal width.
- **Totals:** `--total=auto` (the default) writes `total` after more than one input, `always`
  also after one, `never` not at all, and `only` only the totals without a name. The argument
  may be a unique prefix; an invalid or ambiguous one is a usage error with gnulib's argmatch
  message and the list of valid arguments.
- **Errors:** a file that cannot be opened writes `wc: NAME: MESSAGE` and no counts; a directory
  writes `wc: NAME: Is a directory` and then zeros, like the failed read(2) in wc.c; standard
  input that is a directory is named `'standard input'`. Any error makes the exit status 1.
  Reading the terminal stops with the notice `terminal-input-not-simulated` (ADR 0058).
- `--files0-from`, `--help` and `--version` give the notice `option-not-simulated`.
- `wc` leaves the list of commands the game does not simulate and gets a `help` topic in both
  languages; its handbook entry follows with M4.7.

## Alternatives considered

- **Always pad to 7 columns:** simpler, but every `wc -l file` in a level would show a line that
  real Debian does not write.
- **Simulate `--files0-from`:** no level of chapters 0–2 needs it, and its NUL-separated input
  cannot be typed in the game's terminal.

## Consequences

- Levels can check `wc -l` and `wc -w` outputs, also in pipelines.
- Whether control characters start a word, and the message for a directory as standard input,
  are marked `@differential` for milestone M6.
