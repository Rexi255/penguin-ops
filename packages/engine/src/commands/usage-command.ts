// Commands that write their own text after a usage error, such as `sed` (its whole usage) and
// `diff` (`diff: Try 'diff --help' for more information.`). `defineCommand` always writes the
// line of the coreutils, so these commands read their option tables here. The rules are the
// same: an option the game does not simulate stops the input with a game notice.

import type { CommandInvocation, RegisteredCommand } from "../command-registry";
import {
  optionErrorMessage,
  type OptionSpec,
  type ParsedOption,
  parseOptions,
  validateOptionSpecs,
} from "../options";

/** A command with a usage text of its own. */
export interface UsageCommandDefinition<Id extends string> {
  readonly name: string;
  /** The complete option table of the real command. */
  readonly options: readonly OptionSpec<Id>[];
  /** The ids of the options the game simulates. */
  readonly simulated: readonly Id[];
  /** The exit status after a usage error. */
  readonly usageErrorStatus: number;
  /** What the command writes after the message of a usage error, with a newline at the end. */
  readonly usage: (name: string) => string;
  /** The message for an invalid option argument, without the command name, or `undefined`. */
  readonly checkOption?: (option: ParsedOption<Id>) => string | undefined;
  readonly run: (invocation: CommandInvocation<Id>) => ReturnType<RegisteredCommand["run"]>;
}

/** Builds the command of `definition`; it reads its arguments like `defineCommand`. */
export function defineUsageCommand<Id extends string>(
  definition: UsageCommandDefinition<Id>,
): RegisteredCommand {
  const { name, options: specs, usageErrorStatus, usage, checkOption, run } = definition;
  validateOptionSpecs(specs);
  const simulated = new Set<Id>(definition.simulated);
  return {
    name,
    run: (context) => {
      const parsed = parseOptions(context.args, specs);
      for (const option of parsed.options) {
        if (!simulated.has(option.id)) {
          return { stop: { key: "option-not-simulated", option: option.name } };
        }
        const failure = checkOption?.(option);
        if (failure !== undefined) {
          context.stderr(`${context.name}: ${failure}\n${usage(context.name)}`);
          return { exitStatus: usageErrorStatus };
        }
      }
      if (!parsed.ok) {
        context.stderr(optionErrorMessage(context.name, parsed.error) + usage(context.name));
        return { exitStatus: usageErrorStatus };
      }
      return run({ ...context, options: parsed.options, operands: parsed.operands });
    },
  };
}
