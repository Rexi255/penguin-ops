// The bash builtin `shift` (ADR 0187), following bash 5.2's `shift.def`: it drops the first
// positional parameters of a script or function.

import { legalNumber } from "../bash-number";
import { builtinError } from "../builtins";
import type { RegisteredCommand } from "../command-registry";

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
