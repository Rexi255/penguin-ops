// The coreutils command `sleep` 9.7. The game's clock moves only between inputs, so `sleep`
// checks its arguments and is done at once; `sleep infinity` would never end and gives a notice.

import { defineCommand } from "../command-registry";
import { tryHelpMessage } from "../options";
import { localeQuote } from "../quote";
import { readLongDouble } from "./printf-float";

const FAILURE = 1;

export const sleep = defineCommand({
  name: "sleep",
  options: [
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [],
  usageErrorStatus: FAILURE,
  run: ({ name, operands, stderr }) => {
    if (operands.length === 0) {
      stderr(`${name}: missing operand\n${tryHelpMessage(name)}`);
      return { exitStatus: FAILURE };
    }
    const intervals = operands.map((operand) => ({ operand, ...readLongDouble(operand) }));
    const invalid = intervals.filter(
      ({ operand, value, length }) =>
        length === 0 ||
        value.negative ||
        value.kind === "nan" ||
        !/^[smhd]?$/u.test(operand.slice(length)),
    );
    if (invalid.length > 0) {
      const errors = invalid.map(
        ({ operand }) => `${name}: invalid time interval ${localeQuote(operand)}\n`,
      );
      stderr(errors.join("") + tryHelpMessage(name));
      return { exitStatus: FAILURE };
    }
    return intervals.some(({ value }) => value.kind === "infinite")
      ? { stop: { key: "command-not-simulated" } }
      : { exitStatus: 0 };
  },
});
