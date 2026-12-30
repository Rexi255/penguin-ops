// The bash builtin `let`, following bash 5.2's `let.def`: evaluates each argument as arithmetic.
// Its exit status is 0 if the last value is not 0, and 1 if it is 0 or after an error.

import { evaluateArithmetic } from "../arithmetic";
import { builtinError } from "../builtins";
import type { RegisteredCommand } from "../command-registry";
import { assignVariable, readonlyMessage } from "../session";

export const letCommand: RegisteredCommand = {
  name: "let",
  run: ({ name, args, session, stderr }) => {
    if (args[0] === "--help") {
      return { stop: { key: "option-not-simulated", option: "--help" } };
    }
    const expressions = args[0] === "--" ? args.slice(1) : args;
    if (expressions.length === 0) {
      stderr(builtinError(name, "expression expected"));
      return { exitStatus: 1 };
    }
    let current = session;
    let last = 0n;
    for (const expression of expressions) {
      const result = evaluateArithmetic(expression, {
        get: (variable) => current.variables.get(variable),
        set: (variable, value) => {
          const changed = assignVariable(current, variable, value);
          current = changed ?? current;
          return changed !== undefined;
        },
      });
      switch (result.kind) {
        case "value":
          last = result.value;
          break;
        case "error":
          stderr(builtinError(name, result.message));
          return { exitStatus: 1, session: current };
        case "readonly":
          stderr(`bash: ${readonlyMessage(result.name)}\n`);
          return { exitStatus: 1, session: current };
        case "array":
          return { stop: { key: "command-not-simulated" } };
      }
    }
    return { exitStatus: last === 0n ? 1 : 0, session: current };
  },
};
