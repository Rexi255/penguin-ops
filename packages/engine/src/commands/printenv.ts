// The coreutils command `printenv` 9.7: writes the environment, or the values of the variables
// that its operands name. Only exported shell variables are in the environment.

import { defineCommand } from "../command-registry";
import { environmentOf, type Session } from "../session";

/** The exit status when a variable is not set. */
const NOT_SET = 1;

/** The exit status after a usage error, `PRINTENV_FAILURE`. */
const USAGE_ERROR = 2;

/**
 * The environment of the program `program` that the shell started: the exported variables and
 * `_`, in which bash hands every program its own path. Below `env`, `_` is what `env` got, or
 * nothing after `env -i`; `env` marks its children by exporting `_`.
 */
export function programEnvironment(session: Session, program: string): ReadonlyMap<string, string> {
  const environment = environmentOf(session);
  return session.exported.has("_")
    ? environment
    : new Map([...environment, ["_", `/usr/bin/${program}`]]);
}

export const printenv = defineCommand({
  name: "printenv",
  options: [
    { id: "null", short: "0", long: "null", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["null"],
  order: "require-order",
  usageErrorStatus: USAGE_ERROR,
  run: ({ session, name, options, operands, stdout }) => {
    const end = options.length > 0 ? "\0" : "\n";
    const environment = programEnvironment(session, name);
    if (operands.length === 0) {
      stdout([...environment].map(([variable, value]) => `${variable}=${value}${end}`).join(""));
      return { exitStatus: 0 };
    }
    const values = operands.map((operand) => environment.get(operand));
    stdout(values.map((value) => (value === undefined ? "" : value + end)).join(""));
    return { exitStatus: values.includes(undefined) ? NOT_SET : 0 };
  },
});
