// The bash builtin `unset`, following bash 5.2's `set.def`: it removes shell variables, also from
// the environment, and functions (ADR 0187). A name that is not set is no error. Name references
// and array elements do not exist in the game's shell.

import { builtinError, defineBuiltin } from "../builtins";
import { assignVariable } from "../session";
import { isVariableName } from "./export";

export const unset = defineBuiltin({
  name: "unset",
  options: ["f", "n", "v"],
  simulated: ["f", "v"],
  usage: "unset [-f] [-v] [-n] [name ...]",
  run: ({ session, name, options, operands, stderr }) => {
    if (options.includes("f") && options.includes("v")) {
      stderr(builtinError(name, "cannot simultaneously unset a function and a variable"));
      return { exitStatus: 1 };
    }
    let current = session;
    let exitStatus = 0;
    for (const operand of operands) {
      const isVariable =
        current.variables.has(operand) ||
        current.exported.has(operand) ||
        current.readonlyNames?.has(operand) === true;
      // Without an option, a name that is no variable may be a function.
      const unsetsFunction = options.length === 0 && !isVariable;
      if (options.includes("f") || (unsetsFunction && current.functions?.has(operand) === true)) {
        const functions = new Map(current.functions);
        functions.delete(operand);
        current = { ...current, functions };
      } else if (isVariableName(operand)) {
        const changed = assignVariable(current, operand, undefined);
        if (changed === undefined) {
          stderr(builtinError(name, `${operand}: cannot unset: readonly variable`));
          exitStatus = 1;
        }
        current = changed ?? current;
      } else {
        stderr(builtinError(name, `\`${operand}': not a valid identifier`));
        exitStatus = 1;
      }
    }
    return { exitStatus, session: current };
  },
});
