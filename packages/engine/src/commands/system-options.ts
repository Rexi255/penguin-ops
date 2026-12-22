// What the commands about the running system share: programs whose usage errors are not followed
// by the coreutils' "Try ... --help" line (procps prints its whole help text, others nothing),
// and the durations and sizes they print.

import type { CommandInvocation, RegisteredCommand } from "../command-registry";
import type { CommandContext, CommandResult } from "../interpreter";
import {
  optionErrorMessage,
  type OptionOrder,
  type OptionSpec,
  parseOptions,
  validateOptionSpecs,
} from "../options";

/** A command that prints `usage` (or only the message) after a usage error. */
export interface UsageCommandDefinition<Id extends string> {
  readonly name: string;
  readonly options: readonly OptionSpec<Id>[];
  readonly simulated: readonly Id[];
  readonly order?: OptionOrder;
  readonly usageErrorStatus: number;
  /** What the program writes to standard error after getopt's message. */
  readonly usage: (name: string) => string;
  /** Rewrites the arguments before the options are read, for example `-9` of `pkill`. */
  readonly prepare?: (context: CommandContext) => readonly string[];
  readonly run: (invocation: CommandInvocation<Id>) => CommandResult;
}

/** Like `defineCommand`, for programs with their own text after a usage error. */
export function defineUsageCommand<Id extends string>(
  definition: UsageCommandDefinition<Id>,
): RegisteredCommand {
  const { name, options: specs, order = "permute", usageErrorStatus, usage, run } = definition;
  validateOptionSpecs(specs);
  const simulated = new Set<Id>(definition.simulated);
  return {
    name,
    run: (context) => {
      const args = definition.prepare?.(context) ?? context.args;
      const parsed = parseOptions(args, specs, order);
      const unsimulated = parsed.options.find((option) => !simulated.has(option.id));
      if (unsimulated !== undefined) {
        return notSimulated(unsimulated.name);
      }
      if (!parsed.ok) {
        context.stderr(optionErrorMessage(context.name, parsed.error) + usage(context.name));
        return { exitStatus: usageErrorStatus };
      }
      return run({ ...context, options: parsed.options, operands: parsed.operands });
    },
  };
}

/** The notice for an option or argument that the game does not simulate. */
export function notSimulated(option: string): CommandResult {
  return { stop: { key: "option-not-simulated", option } };
}

/** The spec of a flag with a short and a long name, or only one of them. */
export function flag<Id extends string>(
  id: Id,
  short: string | undefined,
  long: string | undefined = id,
): OptionSpec<Id> {
  return { ...names(id, short, long), argument: "none" };
}

/** The spec of an option that takes an argument. */
export function withValue<Id extends string>(
  id: Id,
  short: string | undefined,
  long: string | undefined = id,
): OptionSpec<Id> {
  return { ...names(id, short, long), argument: "required" };
}

function names<Id extends string>(
  id: Id,
  short: string | undefined,
  long: string | undefined,
): Omit<OptionSpec<Id>, "argument"> {
  return {
    id,
    ...(short === undefined ? {} : { short }),
    ...(long === undefined || long === "" ? {} : { long }),
  };
}

/** `value` with at least `width` digits. */
export function digits(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

/** A table whose columns are as wide as their widest cell; the last cell is not padded. */
export function plainTable(rows: readonly (readonly string[])[]): string {
  const widths: number[] = [];
  for (const row of rows) {
    for (const [index, cell] of row.entries()) {
      widths[index] = Math.max(widths[index] ?? 0, cell.length);
    }
  }
  return rows
    .map((row) => {
      const cells = row.map((cell, index) =>
        index === row.length - 1 ? cell : cell.padEnd(widths[index] ?? 0),
      );
      return `${cells.join(" ")}\n`;
    })
    .join("");
}
