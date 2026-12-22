// The coreutils command `uniq` 9.7, following `src/uniq.c`: writes the lines of its input without
// repeating a line that equals the one before it. `-c` counts, `-d` and `-u` write only repeated
// or only unique lines, `-D` every repeated line and `--group` all lines with empty lines between
// the groups. `-i`, `-f N`, `-s N` and `-w N` change what is compared; since coreutils 9.5 `-s`
// and `-w` count characters. The obsolete forms `-N` and `+N` are not simulated.

import { type CommandInvocation, defineCommand, type OptionFailure } from "../command-registry";
import { writeFile } from "../fs-write";
import type { CommandResult } from "../interpreter";
import type { ParsedOption } from "../options";
import { shellQuote, shellQuoteAlways } from "../quote";
import type { World } from "../world";
import { xnumtoumax } from "../xstrtol";
import { STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import {
  extraOperand,
  fail,
  FAILURE,
  hasOption,
  HELP_AND_VERSION,
  InputReader,
  IS_A_DIRECTORY,
  lastArgument,
  matchArgument,
  splitRecords,
  usageError,
  WRITE_ERROR_MESSAGES,
} from "./text-input";

type UniqOption =
  | "count"
  | "repeated"
  | "all-repeated"
  | "group"
  | "ignore-case"
  | "unique"
  | "skip-fields"
  | "skip-chars"
  | "check-chars"
  | "zero-terminated"
  | "digit"
  | "help"
  | "version";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** The messages for the invalid numbers of `-f`, `-s` and `-w`. */
const NUMBER_ERRORS: Partial<Record<UniqOption, string>> = {
  "skip-fields": "invalid number of fields to skip",
  "skip-chars": "invalid number of bytes to skip",
  "check-chars": "invalid number of bytes to compare",
};

export const uniq = defineCommand<UniqOption>({
  name: "uniq",
  options: [
    { id: "count", short: "c", long: "count", argument: "none" },
    { id: "repeated", short: "d", long: "repeated", argument: "none" },
    { id: "all-repeated", long: "all-repeated", argument: "optional" },
    { id: "all-repeated", short: "D", argument: "none" },
    { id: "group", long: "group", argument: "optional" },
    { id: "ignore-case", short: "i", long: "ignore-case", argument: "none" },
    { id: "unique", short: "u", long: "unique", argument: "none" },
    { id: "skip-fields", short: "f", long: "skip-fields", argument: "required" },
    { id: "skip-chars", short: "s", long: "skip-chars", argument: "required" },
    { id: "check-chars", short: "w", long: "check-chars", argument: "required" },
    { id: "zero-terminated", short: "z", long: "zero-terminated", argument: "none" },
    ...HELP_AND_VERSION,
    ...DIGITS.map((digit) => ({ id: "digit" as const, short: digit, argument: "none" as const })),
  ],
  simulated: [
    "count",
    "repeated",
    "all-repeated",
    "group",
    "ignore-case",
    "unique",
    "skip-fields",
    "skip-chars",
    "check-chars",
    "zero-terminated",
  ],
  usageErrorStatus: FAILURE,
  checkOption: checkUniqOption,
  run: runUniq,
});

function checkUniqOption(option: ParsedOption<UniqOption>): OptionFailure | undefined {
  const argument = option.argument ?? "";
  const numberError = NUMBER_ERRORS[option.id];
  if (numberError !== undefined && xnumtoumax(argument, "") === undefined) {
    return { message: `${argument}: ${numberError}`, tryHelp: false };
  }
  if (option.argument !== undefined && option.id === "all-repeated") {
    const matched = matchArgument(argument, "--all-repeated", REPEATED_METHODS);
    return matched.ok ? undefined : matched.failure;
  }
  if (option.argument !== undefined && option.id === "group") {
    const matched = matchArgument(argument, "--group", GROUP_METHODS);
    return matched.ok ? undefined : matched.failure;
  }
  return undefined;
}

/** Where empty lines go between groups of lines (`--group`, `--all-repeated`). */
type Delimiting = "none" | "prepend" | "append" | "separate" | "both";

const REPEATED_METHODS: readonly (readonly [Delimiting])[] = [["none"], ["prepend"], ["separate"]];
const GROUP_METHODS: readonly (readonly [Delimiting])[] = [
  ["prepend"],
  ["append"],
  ["separate"],
  ["both"],
];

function runUniq(invocation: CommandInvocation<UniqOption>): CommandResult {
  const extra = extraOperand(invocation, 2);
  if (extra !== undefined) {
    return extra;
  }
  const has = (id: UniqOption) => hasOption(invocation, id);
  if (has("group") && (has("count") || has("repeated") || has("all-repeated") || has("unique"))) {
    return usageError(invocation, "--group is mutually exclusive with -c/-d/-D/-u");
  }
  if (has("count") && has("all-repeated")) {
    return usageError(invocation, "printing all duplicated lines and repeat counts is meaningless");
  }
  const [input = STDIN_OPERAND, output = STDIN_OPERAND] = invocation.operands;
  if (input.startsWith("+") && /^\+\d+$/u.test(input)) {
    return { stop: { key: "option-not-simulated", option: input } };
  }
  const reader = new InputReader(invocation);
  if (input !== STDIN_OPERAND) {
    const opened = reader.readFile(input);
    if (opened.kind === "failed") {
      return fail(invocation, `${shellQuote(input)}: ${opened.message}`);
    }
  } else if (invocation.stdin.kind === "terminal") {
    return TERMINAL_INPUT;
  }
  // The output file is emptied before the input is read, so `uniq f f` loses the lines.
  let world: World | undefined;
  if (output !== STDIN_OPERAND) {
    const opened = writeFile(
      invocation.world,
      invocation.session,
      { path: output, text: "", mode: "truncate" },
      invocation.clock,
    );
    if (!opened.ok) {
      return fail(invocation, `${shellQuote(output)}: ${WRITE_ERROR_MESSAGES[opened.error]}`);
    }
    world = opened.world;
  }
  const current = world === undefined ? invocation : { ...invocation, world };
  const read = new InputReader(current).read(input);
  if (read.kind !== "text") {
    const failed = fail(invocation, `error reading ${shellQuoteAlways(input)}: ${IS_A_DIRECTORY}`);
    return world === undefined ? failed : { exitStatus: FAILURE, world };
  }
  const text = uniqText(read.text, invocation);
  if (world === undefined) {
    invocation.stdout(text);
    return { exitStatus: 0 };
  }
  const written = writeFile(
    world,
    invocation.session,
    { path: output, text, mode: "append" },
    invocation.clock,
  );
  return { exitStatus: 0, world: written.ok ? written.world : world };
}

/** The lines of `text` as the options choose them. */
function uniqText(text: string, invocation: CommandInvocation<UniqOption>): string {
  const has = (id: UniqOption) => hasOption(invocation, id);
  const end = has("zero-terminated") ? "\0" : "\n";
  const key = comparisonKey(invocation);
  const groups: string[][] = [];
  let previous: string | undefined;
  for (const line of splitRecords(text, end).records) {
    const current = key(line);
    if (current === previous) {
      groups.at(-1)?.push(line);
    } else {
      groups.push([line]);
    }
    previous = current;
  }
  if (has("group")) {
    const method = matchMethod(invocation, "group", "--group", GROUP_METHODS) ?? "separate";
    return delimited(groups, method, end);
  }
  const all = has("all-repeated");
  const writesUnique = !has("repeated") && !all;
  const writesFirst = !has("unique");
  const chosen = groups.map((group) => {
    if (group.length === 1) {
      return writesUnique ? group : [];
    }
    const [first = "", ...later] = group;
    return [...(writesFirst ? [first] : []), ...(all ? later : [])];
  });
  if (all) {
    const method =
      matchMethod(invocation, "all-repeated", "--all-repeated", REPEATED_METHODS) ?? "none";
    return delimited(
      chosen.filter((group) => group.length > 0),
      method,
      end,
    );
  }
  return chosen
    .flatMap((lines, index) =>
      lines.map((line) =>
        has("count") ? `${String(groups[index]?.length ?? 0).padStart(7)} ${line}` : line,
      ),
    )
    .map((line) => line + end)
    .join("");
}

function matchMethod(
  invocation: CommandInvocation<UniqOption>,
  id: UniqOption,
  name: string,
  methods: readonly (readonly [Delimiting])[],
): Delimiting | undefined {
  const argument = lastArgument(invocation.options, id);
  if (argument === undefined) {
    return undefined;
  }
  const matched = matchArgument(argument, name, methods);
  return matched.ok ? matched.value : undefined;
}

/** The lines of `groups` with empty lines where `method` wants them. */
function delimited(
  groups: readonly (readonly string[])[],
  method: Delimiting,
  end: string,
): string {
  const texts = groups.map((group) => group.map((line) => line + end).join(""));
  if (method === "none" || texts.length === 0) {
    return texts.join("");
  }
  const before = method === "prepend" || method === "both" ? end : "";
  const after = method === "append" || method === "both" ? end : "";
  return before + texts.join(end) + after;
}

/** The part of a line that `uniq` compares: after `-f` fields and `-s` characters, `-w` long. */
function comparisonKey(invocation: CommandInvocation<UniqOption>): (line: string) => string {
  const number = (id: UniqOption): number | undefined => {
    const argument = lastArgument(invocation.options, id);
    return argument === undefined ? undefined : Number(xnumtoumax(argument, "") ?? 0n);
  };
  const fields = number("skip-fields") ?? 0;
  const skipped = number("skip-chars") ?? 0;
  const checked = number("check-chars");
  const ignoreCase = hasOption(invocation, "ignore-case");
  return (line) => {
    const characters = Array.from(line);
    let start = 0;
    for (let field = 0; field < fields && start < characters.length; field++) {
      while (isFieldSeparator(characters[start])) {
        start++;
      }
      while (start < characters.length && !isFieldSeparator(characters[start])) {
        start++;
      }
    }
    start = Math.min(start + skipped, characters.length);
    const end = checked === undefined ? characters.length : start + checked;
    const text = characters.slice(start, end).join("");
    return ignoreCase ? text.toLowerCase() : text;
  };
}

/** uniq.c's `newline_or_blank`. */
function isFieldSeparator(character: string | undefined): boolean {
  return character === " " || character === "\t" || character === "\n";
}
