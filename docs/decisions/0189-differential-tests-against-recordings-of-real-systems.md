# 0189. Differential tests against recordings of real systems

- Status: Accepted
- Date: 2026-12-30
- Supersedes: –

## Context

ADR 0004 plans differential tests (M6): CI runs a list of cases in the simulation and in the official
Debian 13 container and compares the results. Since then CI has been paused (ADR 0183), and the
owner's work machine has neither Docker nor WSL, on purpose. So nothing that runs with every commit can
reach a real Debian 13. About 200 places in the tests are marked `@differential`: their expected output comes from
memory.

Git for Windows brings a real Bash with GNU coreutils, grep, sed, findutils and diffutils. Its versions
are close to those of Debian 13, but not the same: Bash 5.3 instead of 5.2, coreutils 9.0 instead of
9.7, sed 4.10 instead of 4.9, and GNU awk instead of mawk.

## Decision

- **Cases** are plain Bash in `tests/differential/cases/*.sh`. The paragraphs of a file are its cases;
  the first one is the setup that runs before each of them.
- **The same line runs on both sides:** `bash ../case.sh` in the same directory, with the output in files
  and an empty input. Compared are standard output, standard error and the exit status, exactly.
- **Recordings** in `tests/differential/recordings/` hold what a real system did, as JSON in the
  repository. `npm test` compares the simulation with every recording and needs no real system.
- **`npm run differential:record`** runs new and changed cases in Git Bash (on Linux: in the system's
  Bash) and updates the recording. `-- --script <file>` writes one script that a normal user runs on any
  Debian 13 machine, and `-- --import <file> debian-13` stores its output as a recording.
- **Every difference has a reason** in `known-differences.ts`: not simulated, or another version, or
  Windows. A listed case that starts to match fails the test, so the list cannot go stale. A difference
  without a reason is a bug in the simulation.
- **Git Bash is a first filter, not the reference.** Debian 13 stays the truth (ADR 0004). Where a
  version explains a difference, the simulation keeps what is known of Debian's version. A test
  loses its `@differential` mark only through a recording of Debian 13.

## Alternatives considered

- **The Debian 13 container in CI, as ADR 0004 describes it:** the exact reference, but CI is paused, and
  a comparison that only runs there finds errors late. The recording of a container works as well:
  the script runs in it unchanged as a normal user.
- **Docker or WSL on the work machine:** decided against by the owner; memory is scarce there.
- **Expected output by hand:** what the unit tests do already. It repeats the mistakes of whoever writes
  both sides, which is what these tests are for.

## Consequences

- The first comparison of about 1,100 cases found more than a dozen bugs in the simulation, which are
  fixed with it.
- New commands and options get cases first: record, then implement until the recording matches.
- Until a Debian 13 recording exists, Bash 5.3's messages, mawk's number formats and the changed
  messages of coreutils 9.1 to 9.7 stay unverified. Recording them needs a Debian 13 machine and the
  owner.
- `git-bash.json` changes with the installed Git for Windows only when somebody records all cases anew.
- If CI ever compares with a live container again, that is an addition, not a replacement.
