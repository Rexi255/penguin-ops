// The bash builtin `set` without arguments: it lists all shell variables, sorted by name, in a
// form that the shell can read again. Options of the shell (`set -e`) and positional parameters
// (`set a b`) are not simulated.

import type { RegisteredCommand } from "../command-registry";
import { variableList } from "./export";

export const set: RegisteredCommand = {
  name: "set",
  run: ({ session, args, stdout }) => {
    const [first] = args;
    if (first !== undefined) {
      return /^[-+]./u.test(first)
        ? { stop: { key: "option-not-simulated", option: first } }
        : { stop: { key: "command-not-simulated" } };
    }
    stdout(variableList(session));
    return { exitStatus: 0 };
  },
};
