# 0188. Accounts, sudo from a promotion on, and su

- Status: Accepted
- Date: 2026-12-22
- Supersedes: –

## Context

ROADMAP M5.10c asks for `sudo`, `su`, `useradd`, `usermod`, `passwd` and their like. Someone has to
decide who may use `sudo` in the story, and whether it asks for a password: the player never chose
one. The engine knows accounts as lists (`Host.users`, `Host.groups`, ADR 0041), but the files that
every administrator reads, `/etc/passwd` and `/etc/group`, did not exist.

## Decision

- **Who may use `sudo`** (the owner, 2026-12-22): the player from the promotion to junior Linux admin
  on, in tickets and in the playground. Before that, `sudo` gives the error of the real program, "NAME
  is not in the sudoers file." The engine only looks at Debian's group `sudo`; `mayUseSudo` in
  `packages/gameplay` decides by the rank, and `levelWorldSpec` puts the player into the group.
  A terminal that is open during the promotion keeps its groups, like a real login.
- **No password for `sudo`** (the owner, 2026-12-22): it works as with `NOPASSWD`, and `sudo -l` says so.
- **The player's account has no password** until they set one with `passwd`. All other accounts,
  also root, are locked, so `su` fails for them until root sets a password.
- **Passwords** are kept as a salted hash in the field of `/etc/shadow`. It looks like Debian's yescrypt
  but comes from SHA-512. It lives only in the world of the terminal, never in a save.
- **Account files.** `/etc/passwd`, `/etc/group` and `/etc/shadow` are written from the lists when a world
  starts and after each change. The lists stay the truth: a player who edits the files as root
  changes no account.
- **`su` and `sudo`** run a command with another user's IDs and environment through
  `CommandContext.runCommand`. Without a command they put a new shell in the place of the current one
  (ADR 0187). Only `bash` can be such a shell; `/bin/sh`, the default of `useradd`, gives the notice
  `shell-not-simulated`.
- **Programs in `/usr/sbin`** are "command not found" for users without that directory in `PATH`, as on
  Debian, and Tab does not offer them.
- **Commands:** `useradd`, `usermod`, `userdel`, `groupadd`, `groupmod`, `groupdel`, `gpasswd`, `passwd`,
  Debian's `adduser`, `addgroup`, `deluser` and `delgroup`, `nologin`, `su` and `sudo`.

## Alternatives considered

- **`sudo` from the start, or from chapter 6 on, where the curriculum teaches it:** simpler for levels,
  but the owner wants it to be a reward of the career.
- **Asking for a password that the game shows:** realistic, but one more thing to remember and type.
- **Reading the accounts from the files:** exact, but every command would parse files that a player can
  break.

## Consequences

- The curriculum teaches `sudo` in chapter 6, long before the promotion at about chapter 20. That needs a
  decision before chapter 6 is planned: an earlier promotion, or a chapter that works without `sudo`.
- Reference solutions run without `sudo`, so a level cannot require it yet.
- Password ages (`chage`, `passwd -S`), group passwords, `visudo` and `/etc/sudoers` are not simulated.
- The messages come from memory; their tests are marked `@differential` for M6.
