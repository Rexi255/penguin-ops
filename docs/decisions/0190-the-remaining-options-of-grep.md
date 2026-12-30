# 0190. The remaining options of grep

- Status: Accepted
- Date: 2026-12-30
- Supersedes: –

## Context

ADR 0064 left out `grep`'s options for context, `-o`, `-m` and the choice of files, because `-o` needs
POSIX's longest match, which the engine did not have. Since ADR 0171 and the matcher for `sed` and `awk` it
does. Chapter 3 teaches searching, and beginners' guides use `grep -A`, `-o` and `--include` a lot.

## Decision

- **Simulated now:** `-A`, `-B`, `-C`, `-NUM`, `--group-separator`, `--no-group-separator`, `-m`, `-o`,
  `-b`, `-T`, `-Z`, `-f`, `--include`, `--exclude`, `--exclude-dir`, `-a`, `-I`, `--binary-files`, `-U`,
  `--label` and `--line-buffered`. This extends ADR 0064; its other rules stay.
- **`-o`** uses the longest of the leftmost matches (`compilePosixRegex`), across all patterns.
- **Two new files:** `grep-output.ts` writes lines with heads, context and separators, `grep-files.ts`
  decides which files `-r` leaves out.
- **`--color`** accepts only `never`. Everything else gives the notice `option-not-simulated`, because the
  game's terminal shows no colours; colouring matches is a visual change that needs the owner.
- **Still not simulated:** `-P`, `-z`, `-u`, `-d`, `-D`, `-X` and `--exclude-from`.
- **Evidence:** the behaviour was measured first with 140 more cases for the differential tests
  (ADR 0189).

## Alternatives considered

- **Ignore `--color` silently:** the command would work, but the game would pretend (ADR 0004).
- **Only `-A`, `-B`, `-C` and `-o`:** less code, but the others are small once lines are written in one
  place.

## Consequences

- A cluster such as `-1 -2` reads as 12 instead of 2, because the option parser does not say where an
  argument ends. The differential tests list this case.
- A file of `-f` that is missing is reported after errors in later options, not before them.
