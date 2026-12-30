// The bash builtins `shift` and `local` (ADR 0187), following bash 5.2's `shift.def` and
// `declare.def`: `shift` drops the first positional parameters of a script or function, `local`
// makes variables that end with the function.

import { legalNumber } from "../bash-number";
import { builtinError, defineBuiltin } from "../builtins";
import type { RegisteredCommand } from "../command-registry";
import { makeLocal, setVariable } from "../session";
import { quotedIfNeeded } from "./bash-quote";
import { isVariableName, sortedNames } from "./export";

export const shift: RegisteredCommand = {
  name: "shift",
  run: ({ name, args, session, stderr }) => {
    const [first, ...more] = args[0] === "--" ? args.slice(1) : args;
    if (first === "--help") {
      return { stop: { key: "option-not-simulated", option: first } };
    }
    const count = first === undefined ? 1n : legalNumber(first);
    if (count === undefined) {
      stderr(builtinError(name, `${first ?? ""}: numeric argument required`));
      return { discard: true };
    }
    if (more.length > 0) {
      stderr(builtinError(name, "too many arguments"));
      return { discard: true };
    }
    if (count < 0n) {
      stderr(builtinError(name, `${count.toString()}: shift count out of range`));
      return { exitStatus: 1 };
    }
    const positional = session.positional ?? [];
    if (count > positional.length) {
      return { exitStatus: 1 };
    }
    return { exitStatus: 0, session: { ...session, positional: positional.slice(Number(count)) } };
  },
};

export const local = defineBuiltin({
  name: "local",
  options: Array.from("aAfFgiIlnprtux"),
  simulated: [],
  usage: "local [option] name[=value] ...",
  run: ({ session, name, operands, stdout, stderr }) => {
    if (session.locals === undefined) {
      stderr(builtinError(name, "can only be used in a function"));
      return { exitStatus: 1 };
    }
    if (operands.length === 0) {
      for (const variable of sortedNames(session.locals.keys())) {
        const value = session.variables.get(variable);
        stdout(`${variable}${value === undefined ? "" : `=${quotedIfNeeded(value)}`}\n`);
      }
      return { exitStatus: 0 };
    }
    let current = session;
    let exitStatus = 0;
    for (const operand of operands) {
      const [, variable = operand, append = "", value] =
        /^([^=]*?)(\+?)=(.*)$/su.exec(operand) ?? [];
      if (!isVariableName(variable)) {
        stderr(builtinError(name, `\`${operand}': not a valid identifier`));
        exitStatus = 1;
        continue;
      }
      current = makeLocal(current, variable);
      if (value !== undefined) {
        const before = append === "" ? "" : (current.variables.get(variable) ?? "");
        current = setVariable(current, variable, before + value);
      }
    }
    return { exitStatus, session: current };
  },
});
