// The bash builtin `unset`, following bash 5.2's `set.def`: it removes shell variables, also from
// the environment. A name that is not set is no error. Functions, name references and array
// elements do not exist in the game's shell.

import { builtinError, defineBuiltin } from "../builtins";
import { setVariable } from "../session";
import { isVariableName } from "./export";

export const unset = defineBuiltin({
  name: "unset",
  options: ["f", "n", "v"],
  simulated: ["v"],
  usage: "unset [-f] [-v] [-n] [name ...]",
  run: ({ session, name, operands, stderr }) => {
    let current = session;
    let exitStatus = 0;
    for (const operand of operands) {
      if (isVariableName(operand)) {
        current = setVariable(current, operand, undefined);
      } else {
        stderr(builtinError(name, `\`${operand}': not a valid identifier`));
        exitStatus = 1;
      }
    }
    return { exitStatus, session: current };
  },
});
