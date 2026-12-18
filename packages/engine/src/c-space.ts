// C's `isspace` in the C and UTF-8 locales, shared by the parsers of numbers (bash's
// `legal_number`, gnulib's `xstrtol`) and the `[:space:]` class of glob patterns.
//
// A set instead of a regular expression class: Stryker's regex mutator reads `\v` in a class as a
// shorthand like `\s` and writes the invalid escape `\V` into its mutant (ADR 0176).

const C_SPACE = new Set([" ", "\t", "\n", "\v", "\f", "\r"]);

/** Whether `character` is one of C's six white-space characters. */
export function isCSpace(character: string): boolean {
  return C_SPACE.has(character);
}
