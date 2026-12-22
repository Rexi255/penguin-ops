// Questions that `rm`, `mv`, `cp` and `ln` ask before they remove or replace a file, like gnulib's
// `yesno`: an answer that starts with `y` or `Y` means yes, everything else, also the end of the
// input, means no (ADR 0187).

import type { CommandContext, CommandStop } from "../interpreter";
import type { World } from "../world";

/** A question on the terminal that nobody can answer, as when a reference solution is checked. */
export class UnansweredQuestion extends Error {
  constructor() {
    super("nobody can answer the question");
  }
}

/** Writes `NAME: QUESTION? ` to standard error and reads the answer from standard input. */
export function confirm({ name, stdin, stderr }: CommandContext, question: string): boolean {
  stderr(`${name}: ${question}? `);
  switch (stdin.kind) {
    case "terminal":
      if (stdin.readLine === undefined) {
        throw new UnansweredQuestion();
      }
      return isYes(stdin.readLine() ?? "");
    case "text":
      return isYes(stdin.consume?.((rest) => lineLength(rest)) ?? "");
    case "directory":
      return false;
  }
}

/** The result of a command after a question that nobody can answer; `world` is as it is then. */
export function unansweredStop(world: World): CommandStop {
  return { stop: { key: "terminal-input-not-simulated" }, world };
}

/** The length of the first line of `text` with its line break. */
export function lineLength(text: string): number {
  const end = text.indexOf("\n");
  return end === -1 ? text.length : end + 1;
}

function isYes(answer: string): boolean {
  return /^[yY]/u.test(answer);
}
