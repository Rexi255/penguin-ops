# 0130. A game notice for real commands that the game does not simulate

- Status: Accepted
- Date: 2026-12-04
- Supersedes: [0047](0047-shell-execution-of-lists-pipelines-and-assignments.md) (only the command
  not found message for real commands)

## Context

ADR 0047 made every name that the shell does not find write `bash: NAME: command not found`
with exit status 127. The game simulates only the commands of the chapters so far. A player who
types a real Linux command such as `rmdir`, `wc`, `chmod` or the bash builtin `export` is told
that it does not exist. That teaches something wrong about Linux, and it breaks the engine rule
that unsupported features never pretend: unsupported options already stop the input with the
notice `option-not-simulated` (ADR 0052). The code review of 2026-12-04 found the gap, and the
owner asked to fix it.

## Decision

- `packages/engine/src/known-commands.ts` lists `KNOWN_COMMANDS`: the bash 5.2 builtins, the
  programs of GNU coreutils 9.7 and the commands of other packages that every Debian 13
  installation has (priority required and important: findutils, grep, sed, mawk, diffutils,
  gzip, tar, util-linux, procps, login, passwd, hostname, debianutils, iproute2, iputils-ping,
  apt, dpkg, systemd, less, nano, vim-tiny, man-db). It holds no command that the game
  simulates; a test keeps it so.
- When the shell does not find a name among the simulated commands and the name is in
  `KNOWN_COMMANDS`, the input stops with the game notice `command-not-simulated`, like an
  unsimulated option: exit status 1, the rest of the input does not run, files that the
  command's redirections opened stay, and assignments before it are not kept.
- Every other name still gives `bash: NAME: command not found` and exit status 127, as in ADR
  0047. Commands that a default Debian 13 does not install (`sudo`, `curl`, `vim`) are not in
  the list, because a real system would not find them either.
- The UI shows the notice in both languages: "PenguinOps does not simulate the command
  {command} yet, so the input stopped here."

## Alternatives considered

- **Keep `command not found` for every unknown name:** Simple and exactly what ADR 0047 said, but
  it tells beginners that real commands do not exist on Linux.
- **A notice for every unknown name:** Typos such as `sl` would then claim to be real commands,
  and the player would never see bash's real message.
- **Write `command not found` and add a game notice after it:** The output would still claim
  that the command is missing, which is the wrong fact this decision removes.
- **Take the list from the game's world (`/usr/bin`):** The worlds hold no executables yet
  (ADR 0047, `command-path`). The list can move into the worlds when they do.

## Consequences

- A tip or check rule can no longer expect `command not found` for a name in the list. No level
  does so today.
- A new simulated command must be removed from `KNOWN_COMMANDS` in the same work package; the
  test fails otherwise.
- Milestone M6 checks the list against a real Debian 13.
