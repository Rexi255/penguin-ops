// The command `which` of debianutils 5: writes the paths of programs. It is a shell script that
// only looks into the directories of `PATH`, so it knows neither the builtins of bash nor its
// keywords: `which cd` writes nothing and fails.

import type { RegisteredCommand } from "../command-registry";
import { parseBuiltinOptions } from "../builtins";
import { programPaths } from "./command-names";

/** The exit status after an option that does not exist. */
const USAGE_ERROR = 2;

export const which: RegisteredCommand = {
  name: "which",
  run: (context) => {
    // The script reads its options with the shell's `getopts`, which ends at the first operand.
    const parsed = parseBuiltinOptions(context.args, ["a", "s"]);
    if (parsed.kind !== "parsed") {
      const option = parsed.kind === "invalid" ? parsed.option : "--";
      context.stderr(`Illegal option ${option}\nUsage: /usr/bin/which [-as] args\n`);
      return { exitStatus: USAGE_ERROR };
    }
    let exitStatus = parsed.operands.length === 0 ? 1 : 0;
    for (const operand of parsed.operands) {
      const paths = programPaths(context, operand);
      if (paths.length === 0) {
        exitStatus = 1;
      }
      if (!parsed.options.includes("s")) {
        const shown = parsed.options.includes("a") ? paths : paths.slice(0, 1);
        context.stdout(shown.map((path) => `${path}\n`).join(""));
      }
    }
    return { exitStatus };
  },
};
