# 0186. Links and /dev/null

- Status: Accepted
- Date: 2026-12-22
- Supersedes: –

## Context

The file system of the engine knew only files and directories (ADR 0041). ROADMAP M5.10b asks for
`ln`, `ln -s`, links in the commands that meet them, and `/dev/null`. The tree is immutable and has
no inodes, and a session names its working directory with the path that bash shows (ADR 0053).

## Decision

- **Node kinds.** `FsNode` is `file`, `symlink`, `character-device` or `directory`. A symbolic link
  holds its target as written.
- **Lookup.** `lookup` follows symbolic links like stat(2), at most 40 in one path (then `ELOOP`);
  `lookupLink` stops at a link that ends the path, like lstat(2). As on Debian 13,
  `fs.protected_symlinks` and `fs.protected_hardlinks` are on.
- **Hard links are equal copies.** All names of a file hold equal copies of its node with the same
  `hardLinks` (`id` and `count`). `replaceNode` changes all of them together, and removing or
  replacing a name lowers the count of the others.
- **Inode numbers** come from the canonical path. A file that got a second name keeps the number it
  had then.
- **The working directory stays the name that bash shows.** `pwd` gives it, `workingDirectoryPath`
  gives the directory behind it (`pwd -P`), and the check rule `cwd_is` compares the directories
  behind both paths, so `cd` through a link solves a goal too.
- **`/dev/null`** is on every host, added by `buildWorld`; a world cannot list it itself. Reading it
  gives nothing, and what is written to it is discarded. There are no other devices.
- **Commands** follow or keep links as their originals do. An option that would need more, such as
  `chmod -h` or `chown -R -L`, gives a notice.
- **`ls`** has `-A`, `-d`, `-h`, `-H`, `-i`, `-L`, `-r`, `-R`, `-S` and `-t` (M5.10e).
- **Transcript tests.** `replay` in `commands/transcript-testing.ts` runs the inputs of a terminal
  transcript and returns the transcript with what really happened. Tests of behaviour that crosses
  many commands use it.

## Alternatives considered

- **A table of inodes with directories that hold numbers:** the exact model, but every function that
  walks or changes the tree, the world builder and many tests would change for a rare case.
- **The physical path as the working directory:** `cd link; pwd` would show another name than bash.
- **`/dev/null` only in the shell's redirections:** `cat /dev/null`, `ls -l /dev/null` and
  `grep x /dev/null file` would fail.

## Consequences

- Levels can teach links as soon as a chapter needs them. The level format cannot describe a link in
  the start state yet; `NodeSpec.linkTo` of the world builder is ready for it.
- When a link is renamed or removed while a session stands in it, `pwd -P` fails, while the real
  shell would still know the directory.
- A file without a second name gets another inode number when it is renamed.
- `/dev` is now in the root directory of every host, so `ls /` shows it.
