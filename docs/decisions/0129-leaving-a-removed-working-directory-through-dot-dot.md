# 0129. Leaving a removed working directory through dot-dot

- Status: Accepted
- Date: 2026-12-04
- Supersedes: [0053](0053-bash-builtins-and-the-first-commands-after-bash-5-2-and-coreutils.md)
  (only the known gap of cd .. from a removed directory)

## Context

ADR 0053 listed a known gap: when the player removes the directory they stand in (`cd e;
rm -r ../e`), `cd ..` fails in the game with `bash: cd: ..: No such file or directory`. On Linux
it works. Bash first tries the name by text (`/home/alice/e/..`), which fails because `e` is
gone, and then calls chdir(2) with `..` as written. The kernel still holds the removed directory
as the process's working directory, and that directory still knows its old parent, so `..`
reaches it. A beginner who removed their working directory would get stuck in the game, and the
code review of 2026-12-04 found the gap again.

The game keeps the working directory only as a text (`Session.cwd`, ADR 0053). There is no node
of a removed directory left in the world.

## Decision

`lookup` (`packages/engine/src/lookup.ts`) resolves a relative path from a removed working
directory as the kernel does, as far as the game can model it without the removed nodes:

- The working directory's components are walked as long as they lead to directories. Every
  component after that counts as a removed directory below the last one reached.
- In a removed directory, `.` stays and `..` goes up to the old parent. Any other name fails
  with ENOENT, as the kernel's lookup in a removed directory does.
- Once the path is back in a directory that exists, the rest of the path is walked normally,
  with every permission check.
- A path that ends inside a removed directory (`.` or a `..` that only reaches another removed
  directory) still fails with ENOENT, because the game has no node to return.
- The modes of removed directories are gone, so their search permission is not checked.

Every command gets this through `lookup`, not only `cd`: `ls ..`, `cat ../notes.txt` and
`cd ../docs` work from a removed working directory.

## Alternatives considered

- **Keep the gap until M6:** The player can still escape with `cd` or an absolute path, but a
  beginner does not know that, and the game would teach that `..` breaks.
- **Resolve `..` by text from the working directory's name:** Simple, but wrong where the old
  parent was removed as well or a new directory with the same name was created: the kernel
  follows the old directories, not their names. The chosen walk keeps the removed part separate
  and only uses names for the part that still exists.
- **Keep the nodes of removed directories in the session:** Exact, also for `.` and a `..` into
  another removed directory, but it would put file system state into the session and make the
  save and the rules more complex for a rare case.

## Consequences

- `cd ..` and every relative path that leaves the removed directories work as on Linux. Tests
  are marked `@differential` because they could not be checked against Debian 13.
- Still different from Linux: `cd .` and a `cd ..` that ends in another removed directory fail
  in the game, while Linux changes into the removed directory and bash then reports that it
  cannot name it. `ls` already lists nothing in a removed working directory (ADR 0053).
- If a new directory takes the name of a removed one, the game treats the working directory as
  the new one. Linux would stay in the removed one. Levels never do this.
