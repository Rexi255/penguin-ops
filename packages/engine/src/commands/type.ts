// The bash builtin `type`, following bash 5.2's `type.def`: says how the shell would interpret a
// name: as an alias, a keyword, a function, a builtin or a program (ADR 0187). The game's shell
// has no hashed paths.

import { builtinError, defineBuiltin } from "../builtins";
import { formatFunction } from "../format-function";
import type { CommandContext } from "../interpreter";
import { aliasDefinition } from "./alias";
import { isBuiltin, isKeyword, programPaths } from "./command-names";

/** One meaning of a name: its word for `type -t` and the end of the sentence `NAME is ...`. */
interface Meaning {
  readonly kind: "alias" | "keyword" | "function" | "builtin" | "file";
  readonly description: string;
  /** What `command -v` writes, if it is not the name. */
  readonly short?: string;
}

/** Every meaning of `name` in the order in which the shell looks for them. */
export function meaningsOf(context: CommandContext, name: string): readonly Meaning[] {
  const meanings: Meaning[] = [];
  const { aliases, functions } = context.session;
  const value = aliases?.get(name);
  if (value !== undefined) {
    const short = aliasDefinition(name, value);
    meanings.push({ kind: "alias", description: `aliased to \`${value}'`, short });
  }
  if (isKeyword(name)) {
    meanings.push({ kind: "keyword", description: "a shell keyword" });
  }
  const shellFunction = functions?.get(name);
  if (shellFunction !== undefined) {
    const text = formatFunction(shellFunction.definition);
    meanings.push({ kind: "function", description: `a function\n${text}` });
  }
  if (isBuiltin(context, name)) {
    meanings.push({ kind: "builtin", description: "a shell builtin" });
  }
  for (const path of programPaths(context, name)) {
    meanings.push({ kind: "file", description: path, short: path });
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
        ({ kind }) =>
          (format !== "P" || kind === "file") && (kind !== "function" || !options.includes("f")),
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
