// The command `rev` of util-linux 2.41, following `text-utils/rev.c`: writes every line of its
// inputs with the characters in reverse order. A last line without a newline stays without one.

import { defineCommand } from "../command-registry";
import { shellQuote } from "../quote";
import { TERMINAL_INPUT } from "./head-tail";
import {
  complain,
  FAILURE,
  hasOption,
  InputReader,
  IS_A_DIRECTORY,
  splitRecords,
} from "./text-input";

export const rev = defineCommand({
  name: "rev",
  options: [
    { id: "zero", short: "0", long: "zero", argument: "none" },
    { id: "version", short: "V", long: "version", argument: "none" },
    { id: "help", short: "h", long: "help", argument: "none" },
  ],
  simulated: ["zero"],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const reader = new InputReader(invocation);
    const end = hasOption(invocation, "zero") ? "\0" : "\n";
    // rev knows no `-` for standard input: it is a file with that name.
    const inputs =
      invocation.operands.length === 0
        ? [{ name: "stdin", input: reader.readStdin() }]
        : invocation.operands.map((name) => ({ name, input: reader.readFile(name) }));
    let failed = false;
    for (const { name, input } of inputs) {
      switch (input.kind) {
        case "terminal":
          return TERMINAL_INPUT;
        case "failed":
          complain(invocation, `cannot open ${name}: ${input.message}`);
          failed = true;
          break;
        case "directory":
          complain(invocation, `${shellQuote(name)}: ${IS_A_DIRECTORY}`);
          failed = true;
          break;
        case "text": {
          const { records, terminated } = splitRecords(input.text, end);
          const lines = records.map((line) => Array.from(line).reverse().join(""));
          invocation.stdout(lines.join(end) + (terminated && lines.length > 0 ? end : ""));
          break;
        }
      }
    }
    return { exitStatus: failed ? FAILURE : 0 };
  },
});
