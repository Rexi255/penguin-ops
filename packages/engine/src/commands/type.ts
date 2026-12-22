// The bash builtin `type`, following bash 5.2's `type.def`: says how the shell would interpret a
// name. The game's shell has no aliases, functions and hashed paths, so a name is a keyword, a
// builtin or a program.

import { builtinError, defineBuiltin } from "../builtins";
import type { CommandContext } from "../interpreter";
import { isBuiltin, isKeyword, programPaths } from "./command-names";

/** One meaning of a name: its word for `type -t` and the end of the sentence `NAME is ...`. */
interface Meaning {
  readonly kind: "keyword" | "builtin" | "file";
  readonly description: string;
}

/** Every meaning of `name` in the order in which the shell looks for them. */
export function meaningsOf(context: CommandContext, name: string): readonly Meaning[] {
  const meanings: Meaning[] = [];
  if (isKeyword(name)) {
    meanings.push({ kind: "keyword", description: "a shell keyword" });
  }
  if (isBuiltin(context, name)) {
    meanings.push({ kind: "builtin", description: "a shell builtin" });
  }
  for (const path of programPaths(context, name)) {
    meanings.push({ kind: "file", description: path });
  }
  return meanings;
}

export const type = defineBuiltin({
  name: "type",
  options: ["a", "f", "p", "P", "t"],
  simulated: ["a", "f", "p", "P", "t"],
  usage: "type [-afptP] name [name ...]",
  run: (context) => {
    const { name, options, operands, stdout, stderr } = context;
    const all = options.includes("a");
    // The last of `-p`, `-P` and `-t` decides what is written.
    const format = options.findLast((letter) => letter !== "a" && letter !== "f");
    let exitStatus = 0;
    for (const operand of operands) {
      const meanings = meaningsOf(context, operand).filter(
        (meaning) => format !== "P" || meaning.kind === "file",
      );
      if (meanings.length === 0) {
        exitStatus = 1;
        if (format === undefined) {
          stderr(builtinError(name, `${operand}: not found`));
        }
      }
      for (const { kind, description } of all ? meanings : meanings.slice(0, 1)) {
        if (format === undefined) {
          stdout(`${operand} is ${description}\n`);
        } else if (format === "t") {
          stdout(`${kind}\n`);
        } else if (kind === "file") {
          stdout(`${description}\n`);
        }
      }
    }
    return { exitStatus };
  },
});
