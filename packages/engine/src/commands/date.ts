// The coreutils command `date` 9.7: writes the game time, or the time that `-d` or the change of
// a file (`-r`) gives, in a format of its own choice. The hosts run on UTC, so `-u` changes
// nothing. Setting the clock, reading dates from a file and other time zones are not simulated.

import { defineCommand } from "../command-registry";
import type { CommandInvocation, OptionFailure } from "../command-registry";
import { hostOf } from "../fs-tree";
import type { CommandResult } from "../interpreter";
import { lookup } from "../lookup";
import { type ParsedOption, tryHelpMessage } from "../options";
import { localeQuote } from "../quote";
import { formatDate } from "./date-format";
import { parseDate } from "./date-parse";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { matchArgument } from "./text-input";

const FAILURE = 1;

const DEFAULT_FORMAT = "%a %b %e %H:%M:%S %Z %Y";
const RFC_EMAIL_FORMAT = "%a, %d %b %Y %H:%M:%S %z";

/** The formats of `-I`; an abbreviation that fits only one of them works too. */
const ISO_FORMATS: ReadonlyMap<string, string> = new Map([
  ["hours", "%Y-%m-%dT%H%:z"],
  ["minutes", "%Y-%m-%dT%H:%M%:z"],
  ["date", "%Y-%m-%d"],
  ["seconds", "%Y-%m-%dT%H:%M:%S%:z"],
  ["ns", "%Y-%m-%dT%H:%M:%S,%N%:z"],
]);

const RFC_3339_FORMATS: ReadonlyMap<string, string> = new Map([
  ["date", "%Y-%m-%d"],
  ["seconds", "%Y-%m-%d %H:%M:%S%:z"],
  ["ns", "%Y-%m-%d %H:%M:%S.%N%:z"],
]);

/** The format that `text` names or abbreviates, or the error. */
function namedFormat(
  formats: ReadonlyMap<string, string>,
  text: string,
  option: string,
): { readonly format: string } | { readonly failure: OptionFailure } {
  const names = [...formats.keys()].map((name) => [name] as const);
  const match = matchArgument(text, option, names);
  return match.ok ? { format: formats.get(match.value) ?? "" } : { failure: match.failure };
}

/** The format of the option `option` if it is one of `-I`, `--rfc-3339` and `-R`. */
function formatOf({ id, argument }: ParsedOption): ReturnType<typeof namedFormat> | undefined {
  switch (id) {
    case "iso-8601":
      return namedFormat(ISO_FORMATS, argument ?? "date", "--iso-8601");
    case "rfc-3339":
      return namedFormat(RFC_3339_FORMATS, argument ?? "", "--rfc-3339");
    case "rfc-email":
      return { format: RFC_EMAIL_FORMAT };
    default:
      return undefined;
  }
}

export const date = defineCommand({
  name: "date",
  options: [
    { id: "date", short: "d", long: "date", argument: "required" },
    { id: "debug", long: "debug", argument: "none" },
    { id: "file", short: "f", long: "file", argument: "required" },
    { id: "iso-8601", short: "I", long: "iso-8601", argument: "optional" },
    { id: "reference", short: "r", long: "reference", argument: "required" },
    { id: "resolution", long: "resolution", argument: "none" },
    { id: "rfc-email", short: "R", long: "rfc-email", argument: "none" },
    { id: "rfc-email", long: "rfc-822", argument: "none" },
    { id: "rfc-email", long: "rfc-2822", argument: "none" },
    { id: "rfc-3339", long: "rfc-3339", argument: "required" },
    { id: "set", short: "s", long: "set", argument: "required" },
    { id: "utc", short: "u", long: "utc", argument: "none" },
    { id: "utc", long: "uct", argument: "none" },
    { id: "utc", long: "universal", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["date", "iso-8601", "reference", "rfc-email", "rfc-3339", "utc"],
  usageErrorStatus: FAILURE,
  checkOption: (option, before) => {
    const isFormat = (id: string): boolean => ["iso-8601", "rfc-email", "rfc-3339"].includes(id);
    if (isFormat(option.id) && before.some((other) => isFormat(other.id))) {
      return { message: "multiple output formats specified", tryHelp: false };
    }
    const named = formatOf(option);
    return named !== undefined && "failure" in named ? named.failure : undefined;
  },
  run: (invocation) => {
    const { name, session, options, operands, clock, stdout } = invocation;
    const last = (id: string) => options.findLast((option) => option.id === id)?.argument;
    const dateText = last("date");
    const reference = last("reference");
    let format: string | undefined;
    for (const option of options) {
      const named = formatOf(option);
      if (named !== undefined && "format" in named) {
        format = named.format;
      }
    }
    const usageError = (message: string): CommandResult =>
      fail(invocation, `${message}\n${tryHelpMessage(name)}`);

    if (dateText !== undefined && reference !== undefined) {
      return usageError("the options to specify dates for printing are mutually exclusive");
    }
    const [operand, extra] = operands;
    if (extra !== undefined) {
      return usageError(`extra operand ${localeQuote(extra)}`);
    }
    if (operand?.startsWith("+") === true) {
      if (format !== undefined) {
        return fail(invocation, "multiple output formats specified\n");
      }
      format = operand.slice(1);
    } else if (operand !== undefined) {
      if (dateText !== undefined || reference !== undefined) {
        return usageError(
          `the argument ${localeQuote(operand)} lacks a leading '+';\n` +
            "when using an option to specify date(s), any non-option\n" +
            "argument must be a format string beginning with '+'",
        );
      }
      // Digits alone would set the clock.
      return /^\d{8,12}(?:\.\d{2})?$/u.test(operand)
        ? { stop: { key: "command-not-simulated" } }
        : fail(invocation, `invalid date ${localeQuote(operand)}\n`);
    }
    const zone = session.variables.get("TZ") ?? "";
    const isUtc = options.some((option) => option.id === "utc");
    if (!isUtc && session.exported.has("TZ") && !/^(?:|:?(?:Etc\/)?(?:UTC|GMT)0?)$/u.test(zone)) {
      return { stop: { key: "variable-not-simulated", variable: "TZ" } };
    }

    let time: number | undefined = clock.now();
    if (dateText !== undefined) {
      time = parseDate(dateText, time);
      if (time === undefined) {
        return fail(invocation, `invalid date ${localeQuote(dateText)}\n`);
      }
    } else if (reference !== undefined) {
      const { root } = hostOf(invocation.world, session);
      const found = lookup(root, session.credentials, session.cwd, reference);
      if (!found.ok) {
        return fail(invocation, `${reference}: ${LOOKUP_ERROR_MESSAGES[found.error]}\n`);
      }
      time = found.node.mtime;
    }
    stdout(`${formatDate(format ?? DEFAULT_FORMAT, time)}\n`);
    return { exitStatus: 0 };
  },
});

function fail({ name, stderr }: CommandInvocation, message: string): CommandResult {
  stderr(`${name}: ${message}`);
  return { exitStatus: FAILURE };
}
