// Reading the two inputs of `join` and `comm`, which end at the first one they cannot read.

import type { CommandInvocation } from "../command-registry";
import type { CommandResult } from "../interpreter";
import { shellQuote } from "../quote";
import { TERMINAL_INPUT } from "./head-tail";
import { fail, InputReader, IS_A_DIRECTORY, splitRecords } from "./text-input";

/** The records of both inputs. */
export interface TwoFiles {
  readonly first: readonly string[];
  readonly second: readonly string[];
}

/**
 * Reads the first two operands, or returns the result of the command after an error. `readError`
 * gives the start of the message for a directory, whose reads fail.
 */
export function readTwoFiles(
  invocation: CommandInvocation,
  end: string,
  readError: (operand: string) => string,
): TwoFiles | CommandResult {
  const reader = new InputReader(invocation);
  const opened = invocation.operands
    .slice(0, 2)
    .map((operand) => ({ operand, input: reader.read(operand) }));
  for (const { operand, input } of opened) {
    if (input.kind === "failed") {
      return fail(invocation, `${shellQuote(operand)}: ${input.message}`);
    }
  }
  const files: (readonly string[])[] = [];
  for (const { operand, input } of opened) {
    if (input.kind === "terminal") {
      return TERMINAL_INPUT;
    }
    if (input.kind !== "text") {
      return fail(invocation, `${readError(operand)}: ${IS_A_DIRECTORY}`);
    }
    files.push(splitRecords(input.text, end).records);
  }
  const [first = [], second = []] = files;
  return { first, second };
}
