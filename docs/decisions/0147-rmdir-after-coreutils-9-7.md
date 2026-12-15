# 0147. rmdir after coreutils 9.7

- Status: Accepted
- Date: 2026-12-15
- Supersedes: –

## Context

ROADMAP M4.2 lists `rmdir` among the engine additions for chapters 0–2: chapter 2 "Tidying up"
teaches it (`docs/CURRICULUM.md`). Until now `rmdir` was in the list of real commands the game
does not simulate (ADR 0130). The file system already has rmdir(2) as `removeEntry` with the
kind `directory`, which `rm -d` and `rm -r` use (ADR 0061). Simulated commands follow coreutils
9.7 of Debian 13 (ADR 0004, ADR 0053).

## Decision

- **`rmdir` follows `src/rmdir.c` of coreutils 9.7.** Each operand is one rmdir(2) through
  `removeEntry`; an error writes `rmdir: failed to remove 'DIR': MESSAGE` with the name in shell
  quoting (`quoteaf`) and makes the exit status 1, and the next operand follows. No operand is the
  usage error `missing operand` with exit status 1.
- **Options:** `-p`/`--parents` (and its deprecated name `--path`), `-v`/`--verbose` and
  `--ignore-fail-on-non-empty` are simulated; `--help` and `--version` give the notice
  `option-not-simulated` like every command's.
- **`-p`** strips trailing slashes, then cuts the name at its last slash with the slashes in a
  row before it and removes that directory, until no slash is left or a removal fails; the
  failure writes `failed to remove directory 'DIR': MESSAGE`. A name that reaches `/` tries `/`
  once, which always fails with "Device or resource busy", as rmdir.c's loop ends there.
- **`-v`** writes `rmdir: removing directory, 'DIR'` before every rmdir(2), also one that fails.
- **`--ignore-fail-on-non-empty`** is silent about ENOTEMPTY, and about EACCES, EPERM and EBUSY
  when the directory can be opened (read permission) and has entries, like rmdir.c's
  `ignorable_failure` with gnulib's `directory_status`.
- rmdir.c's message "Symbolic link not followed" for a trailing slash after a symbolic link is
  not built: the game's file systems have no symbolic links.
- `rmdir` leaves the list of commands the game does not simulate; the tests that used it as the
  example of such a command use `chmod`. It gets a `help` topic in both languages; its handbook
  entry follows with M4.7.

## Alternatives considered

- **Let levels use `rm -d` instead:** chapter 2 teaches `rmdir` by name, and Debian has it.
- **Leave out `--ignore-fail-on-non-empty`:** it is cheap with `removeEntry` and part of the
  command; a missing option would have to stop with a notice anyway.

## Consequences

- Chapter 2's levels can use `rmdir`, `rmdir -p` and `rmdir -v`.
- The order of the kernel's checks decides the message where several apply: a non-empty directory
  in a directory the user may not change reports "Permission denied", as on Linux. Milestone M6
  checks the messages against a real Debian 13.
