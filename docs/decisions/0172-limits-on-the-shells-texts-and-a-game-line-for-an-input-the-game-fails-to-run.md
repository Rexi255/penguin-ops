# 0172. Limits on the shell's texts, and a game line for an input the game fails to run

- Status: Accepted
- Date: 2026-12-17
- Supersedes: –

## Context

The code review of 2026-12-17 found two ways an input could hurt the game itself:

- Bash and coreutils handle texts as long as memory allows, and so did the engine. Thirty
  doublings in one input (`x=a; x=$x$x; …`) asked JavaScript for a string of a gigabyte and threw
  `RangeError: Invalid string length`; 27 doublings worked, and `echo $x` then sent 128 million
  characters to the terminal, which the page cannot draw.
- An error thrown while the engine runs an input (a bug, or the case above) escaped from the
  terminal's key handler. The terminal state stayed as it was, so Enter did nothing visible and
  the player got no word about it.

The engine stays pure (ADR 0006), so a limit must be a count, not a time.

## Decision

- **One limit, `MAX_TEXT_LENGTH`** (`packages/engine/src/limits.ts`), 1,048,576 UTF-16 code units,
  far above the few kilobytes of a level's files:
  - The expanded words of one command line, or of one redirection target, together may not be
    longer. The expansion adds up the lengths of the pieces of a word before it joins them, so no
    text beyond the limit is ever built. The matches of a pattern count too.
  - The value of an assignment, also after `+=`, may not be longer.
  - Beyond either, the input stops with the "unsupported" event `large-text` at the word or
    assignment, like other expansion errors.
  - What one command writes to standard output and standard error together may not be longer.
    The interpreter counts the command's writes; the write beyond the limit stops the command
    with the notice `large-output-not-simulated`. Like a command that stops (ADR 0052), the output
    before it stays, also in files, but changes the command did not return are lost. Each command
    of a pipeline has its own limit.
- **A game line for a failed input.** `submit` of the terminal model catches any error from
  running an input. The terminal shows the input line, then the game line `input-failed` with the
  incident icon: "Something went wrong inside PenguinOps, so this input did not run. Your game is
  safe; try the input again or a different one." The input joins the history, the game time and
  the world stay as they were, and the error goes to the console for a bug report.
- The texts of both notices and of the game line are in the UI catalogs in both languages.

## Alternatives considered

- **No limits, only the error handling:** the game would not freeze on the `RangeError`, but 27
  doublings and `echo $x` would still try to draw 128 million characters in the terminal.
- **Separate, smaller limits for variables, words and output:** more numbers to explain and test
  for no gain; one limit that no level comes near is enough.
- **Truncate long texts silently:** pretends to work, against ADR 0007's rule that what the game
  does not simulate says so.
- **Catch errors in the terminal component for every key:** the model is where an input runs,
  and only there can the terminal show the input and keep it in the history; the other keys do
  not run the engine's commands.

## Consequences

- A player can no longer exhaust the page's memory from the prompt, and an engine bug no longer
  leaves Enter dead: the player sees that something failed and can go on.
- Inputs near the limit are slow (a megabyte of text is split into characters for globbing),
  but they end.
- Real bash has no such limit; tests of it are not differential.
