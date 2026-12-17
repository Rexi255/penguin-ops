// The limits of the shell's texts (ADR 0172). Real bash and coreutils handle texts as long as
// memory allows; the game's world, terminal and save run in one page, where a word doubled with
// `x=$x$x` thirty times would need gigabytes and end the input with an error of JavaScript. A text
// beyond a limit stops the input with a game notice instead.

/**
 * The most characters (UTF-16 code units) the shell handles at once: the expanded words of one
 * command line or redirection, the value of a variable, and what one command writes to standard
 * output and standard error together. The files of a level are a few kilobytes.
 */
export const MAX_TEXT_LENGTH = 1_048_576;
