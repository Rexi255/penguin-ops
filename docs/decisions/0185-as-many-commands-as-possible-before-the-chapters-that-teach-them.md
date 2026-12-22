# 0185. As many commands as possible before the chapters that teach them

- Status: Accepted
- Date: 2026-12-22
- Supersedes: –

## Context

The engine simulated the 21 commands that chapters 0 to 2 teach, and every other command stopped
with a game notice. The owner wants as many commands as possible in the game now, so that the
terminal feels like a real one and later chapters only need content.

## Decision

- The engine simulates the common commands for text, files, permissions, the shell, users,
  processes, services, logs and the network. `help` lists them, and `help NAME` explains each.
- A command joins the handbook only when a level teaches it (ADR 0117).
- **Commands run commands.** `CommandContext.runCommand` runs a child like execvp(3) for `xargs`,
  `find -exec`, `env` and `command`. A notice of the child names the child.
- **Exported variables.** A session knows which variables are exported; an assignment before a
  command exports it for that command.
- **A system behind the commands.** `Host.system` (`HostSystem` in `src/host-system.ts`) holds
  processes, units, the journal, memory, disks and the network as plain data. A host without it
  gets a deterministic default, a Debian 13 workstation in the office network 10.20.0.0/16.
  `kill` and `systemctl` change it, and `ps`, `ss` and `journalctl` show the change.
- **One matcher.** `sed`, `awk` and `find -regex` use the matcher of `grep` (ADR 0171).
- What a command does not simulate still gives a notice (ADR 0052). A command that would run until
  Ctrl+C, such as `ping` without `-c` or `top`, has a notice of its own.
- `help-topics` names the commands `:` and `[`, which cannot be keys of a catalog, `colon` and
  `bracket`.

## Not simulated yet

- `ln` and symbolic links: they need a new kind of node in the file system.
- `sudo`, `su`, `useradd`, `passwd`: who may do what is a decision of the story of chapter 6.
- `nano`, `vi`, `more`, `man`, `top` as a full-screen program: they need a program in the UI.
- `gzip`, `tar`: files hold only text. `curl`, `wget`: no host serves pages. `apt`, `ssh`: chapters
  10 and 11.
- Aliases, jobs, `read` and the control structures of the shell.

## Alternatives considered

- **Commands chapter by chapter:** every chapter would wait for the engine.
- **World data for processes and services first:** the default lets every existing world work; the
  world files can describe a system once a level needs one.

## Consequences

- Most outputs were written from memory or compared with the GNU tools of Git Bash, not with
  Debian 13. Doubtful cases carry `@differential` for M6, which now has much more to check.
- Players can use commands in a ticket that no chapter has taught yet.
- The curriculum (ADR 0024) stays as it is.
- A changed process or unit is not saved: a ticket resumes from its checkpoint (ADR 0106), whose
  world the content builds again.
