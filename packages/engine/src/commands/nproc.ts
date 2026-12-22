// The coreutils command `nproc` 9.7: the number of processors that a program may use. `--ignore`
// leaves some of them out, but at least one stays.

import { defineCommand } from "../command-registry";
import { sessionSystem } from "../host-system";
import { localeQuote } from "../quote";
import { rejectOperands } from "./uname";

export const nproc = defineCommand({
  name: "nproc",
  options: [
    { id: "all", long: "all", argument: "none" },
    { id: "ignore", long: "ignore", argument: "required" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["all", "ignore"],
  usageErrorStatus: 1,
  checkOption: ({ id, argument = "" }) =>
    id === "ignore" && !/^\s*\+?\d+$/u.test(argument)
      ? { message: `invalid number: ${localeQuote(argument)}`, tryHelp: false }
      : undefined,
  run: (invocation) => {
    const { world, session, clock, options, stdout } = invocation;
    const rejected = rejectOperands(invocation);
    if (rejected !== undefined) {
      return rejected;
    }
    const ignored = options.findLast((option) => option.id === "ignore")?.argument ?? "0";
    const { count } = sessionSystem(world, session, clock.now()).cpu;
    stdout(`${String(Math.max(1, count - Number(ignored)))}\n`);
    return { exitStatus: 0 };
  },
});
