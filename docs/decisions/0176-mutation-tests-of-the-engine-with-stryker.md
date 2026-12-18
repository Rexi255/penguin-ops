# 0176. Mutation tests of the engine with Stryker

- Status: Accepted
- Date: 2026-12-18
- Supersedes: –

## Context

ADR 0015 chose Stryker for mutation tests of the engine: a tool inserts small bugs (mutants)
into the code and checks whether a test notices. They run before every release and on demand
through `npm run test:mutation`, with no scheduled runs. ROADMAP M5.4 asks for the first run and
for stronger tests where it finds weak ones. The engine has about 16,000 lines in 71 files;
Stryker makes about 15,000 mutants of them.

The first run showed what such a run needs in this repository:

- **Stryker's regex mutator** reads `\v` inside a character class of a regular expression as a
  shorthand class like `\s` and writes the invalid escape `\V` into its mutant. A file with
  such a class makes every test that imports it fail, so no run gets past its first step.
- **Runaway mutants:** a mutant that turns a loop into one that fills memory without end ate the
  container's memory and ended the session.
- **Slow tests:** Stryker's instrumented code checks at every mutation point which mutant is
  active, which made the tests of the matcher's step budget (ADR 0171) exceed Vitest's 5 seconds.
- **Static mutants:** mutants in module-level tables (the option lists of the commands, the
  tables of display widths and escapes) need every test file reloaded; they are about a quarter
  of the mutants and most of the time.

The first run's score was 88.3 % (15,130 mutants: 12,191 killed, 352 timed out, 1,481 survived,
178 without coverage, 928 that broke the module they are in). Most survivors fell into a few
kinds that no test can notice, and some showed real gaps.

## Decision

**Setup.**

- `@stryker-mutator/core` and `@stryker-mutator/vitest-runner` 10.1.1 (Apache-2.0), pinned
  exactly, as development dependencies.
- `stryker.config.json` mutates `packages/engine/src/**/*.ts` without the tests and runs the
  engine's tests through `vitest.mutation.config.ts`: only the engine's tests (the other
  workspaces cannot notice a mutant inside the engine better), one worker per test runner,
  60 seconds per test. Each test runner gets a heap of 1.5 GB (`testRunnerNodeArgs`), so a
  runaway mutant ends with an error in its own runner.
- `npm run test:mutation` runs `stryker run`; arguments follow after `--`, for example
  `npm run test:mutation -- --mutate packages/engine/src/regex.ts` for one file, or
  `--ignoreStatic` for a quick run without the static mutants. Reports go to
  `reports/mutation/` (HTML and JSON), which git ignores.
- Thresholds: high 90 %, low 80 %, no `break`. The run is a review tool, not a gate: CI does
  not run it (ADR 0015), and no score fails it.
- The engine writes `\v` in no character class of a regular expression literal: C's white
  space is the set in `c-space.ts` (`isCSpace`), shared by `bash-number.ts`, `xstrtol.ts` and
  the `[:space:]` class of `glob.ts`; dfa's warning about a stray backslash before white space
  leaves the control characters out of its class, because they are unprintable first.

**How a run is used.** Before each release, and after larger changes of the engine, the run
covers the whole engine. Every surviving mutant is either killed by a new or sharper test, or
belongs to one of the kinds below that no test can notice. The code gets no
`// Stryker disable` comments: they would fill the code with notes for one tool, and the kinds
are recorded here once.

**Kinds of mutants that no test can notice (equivalent mutants).**

1. **The ids of options a command does not simulate.** An option that is not simulated gives
   the same game notice whatever its id, which names it only inside the table; changing `"archive"`
   to `""` changes nothing. Their argument kinds (`none`, `required`, `optional`) do change
   the parsing; M6 compares them with Debian 13.
2. **Checks of invariants.** A session whose host is not in the world, an instruction the
   Pike VM never gets, the message of an internal `Error` class: they guard against bugs of
   the engine itself and cannot happen through a command line.
3. **Shortcuts and caches.** Merging output chunks before they are joined anyway, a cache of
   compiled character tests, an early `break` when no thread is left, `instruction?.op` where
   the instruction always exists.
4. **Bounds that find nothing more.** A loop that runs one step further than needed and finds
   no element there (`<` against `<=`), `Math.min` against `Math.max` where the longer list
   only adds empty elements, `^` and `$` in a regular expression that is only tested against
   one character.
5. **Redundant conditions.** A condition already implied by another one, such as
   `only !== undefined` after `more.length === 0` in a list that is never empty.

**What the first run found and changed (M5.4).**

- A bug: `compileRegex` added the final `match` instruction outside the check of
  `MAX_PROGRAM_SIZE`. A `grep` or `less` pattern whose program had exactly the allowed size
  threw an Error instead of giving `too-complex`; now it gives the game notice.
- The Pike VM rejects the instructions only the backtracking matcher runs (captures, loop
  registers, back-references) instead of skipping them, so compiling them for it would fail.
- New and sharper tests in 16 test files and a new `fs-tree.test.ts`, about 440 tests in all:
  the table of wide characters of `displayWidth` (31 % before), the decoding of UTF-8 at the
  limits of each length, the second suffixes of `xstrtoumax`, the back-references of the
  matcher against JavaScript's RegExp and its step budget to the exact step, the GNU escapes
  and stray backslashes of `grep`, the POSIX classes `blank`, `space`, `cntrl` and `ascii` of
  glob patterns, the text limit of expanded words and patterns (ADR 0172), the quoting and
  word finding of Tab completion, the empty matches and step budget of the search in `less`,
  and cases of `cp -r`, `mv`, `grep`, `head` and `tail` that only a combination of options or
  files reaches.
- Findings for later, not changed here: glibc rejects a range after a class
  (`[[:alpha:]-z]`) with "Invalid range end", which `grep` accepts; `compareNames` sorts `ß`
  after `t`, while glibc sorts it as `ss`; and nine commands repeat the check that the
  session's host is in the world instead of calling `hostOf` (ROADMAP ideas).

The last run of M5.4 (2026-12-18) scored 90.3 % (15,113 mutants: 12,477 killed, 332 timed out,
1,224 survived, 153 without coverage, 927 that broke their module). About 320 of the 1,377
survivors and mutants without coverage are entries of the commands' option tables (kind 1),
which is why `ls`, `cp` and `mv`, with the longest tables, score lowest (73 % to 80 %); the
rest are of the other kinds. Only `collation.ts` (78 %) is low for another reason: its
survivors are the `ß` finding and comparisons of kind 4.

## Alternatives considered

- **`// Stryker disable` comments at every equivalent mutant:** the score would say more, but
  hundreds of comments for one tool would make the code harder to read; the kinds above
  describe them once.
- **Ignore static mutants by default (`ignoreStatic`):** the run takes about a quarter of the
  time, but the static mutants found the untested table of display widths; the option stays
  available for quick runs.
- **A score that fails the run (`break`), or the run in CI:** a full run takes the better part
  of an hour on four cores; ADR 0015 keeps it out of CI, and a fixed score would push towards
  tests that only kill mutants instead of describing behaviour.
- **A Vitest worker with its own heap limit (`pool: "forks"` with `execArgv`):** Stryker's
  Vitest runner runs the tests in threads, whose workers do not accept the flag.

## Consequences

- `npm run test:mutation` works on Windows and Linux; a full run takes about an hour on four
  cores and needs a few gigabytes of memory, so it is a task for a cloud session before a
  release rather than for the owner's machine.
- The equivalent kinds above make a score of 100 % impossible; the review looks at the
  survivors, not only at the score.
- A new regular expression literal in the engine must not have `\v` in a character class.
- The findings for later wait in the ROADMAP's ideas.
