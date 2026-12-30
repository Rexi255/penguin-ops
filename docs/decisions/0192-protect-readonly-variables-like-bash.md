# 0192. Protect readonly variables like bash

- Status: Accepted
- Date: 2026-12-30
- Supersedes: –

## Context

`readonly` and `declare -r` were not simulated (ADR 0187), although many scripts begin with constants
such as `readonly BACKUP_DIR=/srv/backup`. The comparison with real programs (ADR 0189) listed them as
missing. A readonly variable matters wherever the shell sets one: assignments, `for`, `$((x=1))`,
`${x:=1}`, `read`, `printf -v`, `let`, `export`, `declare`, `local`, `unset` and `cd`.

## Decision

- The session keeps the readonly names next to the exported ones (`readonlyNames`). Everything that a
  player can trigger sets variables with `assignVariable`, which refuses a readonly one. `setVariable`
  stays for the shell's own work, such as giving a function's caller its variables back.
- The effects are bash's: a plain assignment, `$((x=1))` and `${x:=1}` end the line, the
  last one with the exit status 2; a `for` loop, `((…))`
  and the builtins fail with the exit status 1; before a command the assignment is left out and the
  command runs. Nothing takes the attribute away, and programs and new shells do not inherit it.
- The session records whether a readonly variable is one of the shell or local to a function, because bash
  forbids a function its own copy only of the first kind.
- `local` takes `-r`, `-x` and `-p`, and without a name it lists the variables like `declare -p`, as bash 5.2
  does. It listed `name=value` before, from memory.
- Not simulated, with a notice: `readonly -f` for functions, and `-a` and `-A` for arrays.

## Alternatives considered

- **Let `setVariable` check the attribute:** no caller could forget it, but the ends of functions and
  temporary assignments must restore readonly variables, and every caller needs to know of the failure
  for its own message.
- **Keep the notice:** the scripts of the later chapters could not use constants.

## Consequences

- Levels can use and teach constants in scripts.
- The shell's own readonly variables, such as `UID` and `PPID`, are still missing, also in the list of
  `readonly -p`.
- A `sh` script prints dash's message, but goes on with the next line, as after other errors (ADR 0187);
  the real dash ends the script.
- Bash 5.3, which the recordings come from, gives `read` the exit status 2 for some readonly variables.
  The game follows the source of Debian's 5.2.37, which always gives 1.
