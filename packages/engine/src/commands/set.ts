// The bash builtin `set` without arguments: it lists all shell variables, sorted by name, in a
// form that the shell can read again. `set a b` and `set -- a b` set the positional parameters
// (ADR 0187). Options of the shell (`set -e`) are not simulated.

import type { RegisteredCommand } from "../command-registry";
import { variableList } from "./export";

export const set: RegisteredCommand = {
  name: "set",
  run: ({ session, args, stdout }) => {
    const [first] = args;
    if (first !== undefined) {
      if (first !== "--" && /^[-+]./u.test(first)) {
        return { stop: { key: "option-not-simulated", option: first } };
      }
      const positional = first === "--" ? args.slice(1) : args;
      return { exitStatus: 0, session: { ...session, positional } };
    }
    stdout(variableList(session));
    return { exitStatus: 0 };
  },
};
