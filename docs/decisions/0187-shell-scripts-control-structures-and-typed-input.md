# 0187. Shell scripts, control structures and typed input

- Status: Accepted
- Date: 2026-12-22
- Supersedes: –

## Context

The shell of the engine ran simple commands, pipelines and lists (ADR 0045, ADR 0047). ROADMAP
M5.10d asks for aliases, `read`, `$(...)`, `2>&1`, and control structures with scripts. Commands
that read from the terminal stopped with a notice (ADR 0050), because an input ran in one step and
nobody could type into it. The engine stays pure: it cannot wait for a key.

## Decision

- **Syntax.** The lexer and the parser know `if`, `while`, `until`, `for`, `for ((…))`, `case`,
  `{ …; }`, `( … )`, `((…))`, functions, `!`, `$(…)`, backquotes, `$((…))`, here-documents,
  here-strings, `>&`, `<&`, `&>`, `&>>` and `|&`. Background jobs, `[[ … ]]`, `select`, `time`,
  arrays, coprocesses, `<>`, `>|` and `$[…]` still give a notice.
- **Leaving commands.** `break`, `continue`, `return` and `exit` are builtins that return a
  `CommandJump`; the interpreter carries it to the loop, function or shell it means.
- **A budget instead of a clock.** An input may run 10 000 commands and nest 100 levels deep. Then
  it stops with the notice `endless-command-not-simulated`, so `while true` cannot freeze the game.
- **Scripts.** A command name with a `/`, or one that only `PATH` finds, runs the file: its `#!` line
  names the interpreter, a simulated program or shell. `bash`, `sh` and `dash` run files, `-c` texts
  and standard input in a session of their own. Messages of a script carry its name and the line.
- **`sh` is dash only on the surface.** Scripts of `sh` run in the same interpreter, with the form of
  dash's messages and without bash's own builtins. Syntax that dash lacks still works there.
- **Interactive shells.** `bash` alone puts a new session with `parent` in the place of the current
  one, and `exit` returns to it. It has to be the last command of the input. The player's first shell
  does not close: `exit` there gives the notice `last-shell-not-simulated`.
- **Typed input by replay.** `ScriptRun.typed` lists what the player typed so far. A command that
  needs more ends the run with `waiting`, and the caller runs the same input again from the same state
  with one more entry. The engine is deterministic (ADR 0008), so the events are the same again with
  new ones after them, and the terminal shows only those. The clock moves only in the first run.
- **Without `typed`** (reference solutions, the handbook check, checkpoints) such a command still
  stops with a notice. Levels therefore cannot require typed input yet.
- **Rules** are evaluated when the input ends, not while it waits. After Ctrl+C the next input
  evaluates them.
- **Questions.** `rm -i`, `rm -I`, `mv -i`, `cp -i` and `ln -i` ask, on the terminal and through a pipe.
- **Ctrl+D** ends the typed input, leaves an inner shell on an empty line, and deletes the character
  under the cursor elsewhere, as in readline.

## Alternatives considered

- **Generators or async functions for commands that wait:** every command and the interpreter would
  change, and a half-run input could not be stored as a plain value like the rest of the state.
- **A prepared answer per level:** simple, but `cat` and `read` would not work freely.
- **A separate interpreter for dash:** exact, but a second shell for messages that few players see.

## Consequences

- Chapter 13 (Bash scripts) has its engine; `nano` is still missing for writing scripts comfortably.
- An input runs again from its start for every typed line. That is fast enough for typing, and the
  step budget limits it.
- `set -e` and the other shell options, `trap` and `getopts` still give a notice.
- How `type` prints a function, rare error messages and dash's messages come from memory; their tests
  are marked `@differential` for M6.
