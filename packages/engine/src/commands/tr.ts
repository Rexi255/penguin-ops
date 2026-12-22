// The coreutils command `tr` 9.7, following `src/tr.c`: replaces the bytes of standard input that
// are in the first set by those at the same place in the second, deletes them (`-d`) or squeezes
// repeated ones into one (`-s`). `-c` turns the first set around, `-t` cuts it to the length of
// the second, which else repeats its last byte. The strings are read in `tr-sets.ts`. Because tr
// works on bytes, `tr ä a` writes two letters and other sets may break a character, whose bytes
// the game cannot show.

import { type CommandInvocation, defineCommand } from "../command-registry";
import type { CommandResult } from "../interpreter";
import { localeQuote } from "../quote";
import { tryHelpMessage } from "../options";
import { TERMINAL_INPUT } from "./head-tail";
import {
  complain,
  fail,
  FAILURE,
  hasOption,
  HELP_AND_VERSION,
  IS_A_DIRECTORY,
  toByteString,
  writeByteString,
} from "./text-input";
import { allBytes, elementLength, expandSet, parseSet, type SetElement, SetError } from "./tr-sets";

type TrOption = "complement" | "delete" | "squeeze" | "truncate" | "A" | "help" | "version";

export const tr = defineCommand<TrOption>({
  name: "tr",
  options: [
    { id: "complement", short: "c", long: "complement", argument: "none" },
    { id: "complement", short: "C", argument: "none" },
    { id: "delete", short: "d", long: "delete", argument: "none" },
    { id: "squeeze", short: "s", long: "squeeze-repeats", argument: "none" },
    { id: "truncate", short: "t", long: "truncate-set1", argument: "none" },
    { id: "A", short: "A", argument: "none" },
    ...HELP_AND_VERSION,
  ],
  simulated: ["complement", "delete", "squeeze", "truncate"],
  order: "require-order",
  usageErrorStatus: FAILURE,
  run: runTr,
});

/** The usage error for too few or too many strings, or `undefined`. */
function operandError(
  invocation: CommandInvocation<TrOption>,
  deletes: boolean,
  squeezes: boolean,
): CommandResult | undefined {
  const { operands } = invocation;
  const minimum = deletes === squeezes ? 2 : 1;
  const maximum = deletes && !squeezes ? 1 : 2;
  const extra = operands[maximum];
  const last = operands.at(-1);
  let hint = "";
  if (last === undefined) {
    complain(invocation, "missing operand");
  } else if (operands.length < minimum) {
    complain(invocation, `missing operand after ${localeQuote(last)}`);
    hint = squeezes
      ? "Two strings must be given when both deleting and squeezing repeats.\n"
      : "Two strings must be given when translating.\n";
  } else if (extra !== undefined) {
    complain(invocation, `extra operand ${localeQuote(extra)}`);
    hint =
      operands.length === 2
        ? "Only one string may be given when deleting without squeezing repeats.\n"
        : "";
  } else {
    return undefined;
  }
  invocation.stderr(hint + tryHelpMessage(invocation.name));
  return { exitStatus: FAILURE };
}

function runTr(invocation: CommandInvocation<TrOption>): CommandResult {
  const deletes = hasOption(invocation, "delete");
  const squeezes = hasOption(invocation, "squeeze");
  const error = operandError(invocation, deletes, squeezes);
  if (error !== undefined) {
    return error;
  }
  const [first = "", second] = invocation.operands;
  let transform: (bytes: string) => string;
  try {
    const warn = (message: string) => {
      complain(invocation, message);
    };
    const set1 = parseSet(first, warn);
    const set2 = second === undefined ? undefined : parseSet(second, warn);
    transform = buildTransform(set1, set2, {
      deletes,
      squeezes,
      complement: hasOption(invocation, "complement"),
      truncate: hasOption(invocation, "truncate"),
    });
  } catch (failure) {
    if (failure instanceof SetError) {
      return fail(invocation, failure.message);
    }
    throw failure;
  }
  const { stdin } = invocation;
  switch (stdin.kind) {
    case "terminal":
      return TERMINAL_INPUT;
    case "directory":
      return fail(invocation, `read error: ${IS_A_DIRECTORY}`);
    case "text":
      return writeByteString(invocation, transform(toByteString(stdin.text))) ?? { exitStatus: 0 };
  }
}

interface TrSettings {
  readonly deletes: boolean;
  readonly squeezes: boolean;
  readonly complement: boolean;
  readonly truncate: boolean;
}

/** Checks the sets like tr.c's `validate` and returns what `tr` does with its input. */
function buildTransform(
  elements1: readonly SetElement[],
  elements2: readonly SetElement[] | undefined,
  settings: TrSettings,
): (bytes: string) => string {
  const { deletes, squeezes, complement } = settings;
  if (elements1.some(isFill)) {
    throw new SetError("the [c*] repeat construct may not appear in string1");
  }
  const listed = expandSet(elements1);
  const members = new Set(listed);
  const set1 = complement ? allBytes().filter((code) => !members.has(code)) : listed;
  if (elements2 === undefined) {
    return deletes
      ? (bytes) => deleteBytes(bytes, new Set(set1))
      : (bytes) => squeezeBytes(bytes, new Set(set1));
  }
  const fills = elements2.filter(isFill).length;
  if (fills > 1) {
    throw new SetError("only one [c*] repeat construct may appear in string2");
  }
  if (deletes) {
    if (fills > 0) {
      throw new SetError("the [c*] construct may appear in string2 only when translating");
    }
    const set2 = new Set(expandSet(elements2));
    return (bytes) => squeezeBytes(deleteBytes(bytes, new Set(set1)), set2);
  }
  const set2 = translationTargets(elements1, set1, elements2, settings);
  const map = new Map<number, string>();
  for (const [index, code] of set1.entries()) {
    const target = set2[index];
    if (target !== undefined) {
      map.set(code, String.fromCharCode(target));
    }
  }
  const translate = (bytes: string) =>
    Array.from(bytes, (byte) => map.get(byte.charCodeAt(0)) ?? byte).join("");
  return squeezes ? (bytes) => squeezeBytes(translate(bytes), new Set(set2)) : translate;
}

function isFill(element: SetElement): boolean {
  return element.kind === "repeat" && element.count === undefined;
}

function isCaseClass(element: SetElement): boolean {
  return element.kind === "class" && (element.name === "upper" || element.name === "lower");
}

/** The bytes that those of `set1` become, after the checks for translating. */
function translationTargets(
  elements1: readonly SetElement[],
  set1: readonly number[],
  elements2: readonly SetElement[],
  { complement, truncate }: TrSettings,
): readonly number[] {
  if (elements2.some((element) => element.kind === "equivalence")) {
    throw new SetError("[=c=] expressions may not appear in string2 when translating");
  }
  if (elements2.some((element) => element.kind === "class" && !isCaseClass(element))) {
    throw new SetError(
      "when translating, the only character classes that may appear in\n" +
        "string2 are 'upper' and 'lower'",
    );
  }
  const written = elements2.reduce((sum, element) => sum + elementLength(element), 0);
  const fill = Math.max(0, set1.length - written);
  if (!complement) {
    const starts1 = caseClassStarts(elements1, 0);
    const misaligned = [...caseClassStarts(elements2, fill)].some(
      (start) => start <= set1.length && !starts1.has(start),
    );
    if (misaligned) {
      throw new SetError("misaligned [:upper:] and/or [:lower:] construct");
    }
  }
  const set2 = expandSet(elements2, fill);
  if (set1.length > set2.length && !truncate) {
    const last = set2.at(-1);
    if (last === undefined) {
      throw new SetError("when not truncating set1, string2 must be non-empty");
    }
    if (elements2.at(-1)?.kind === "class") {
      throw new SetError(
        "when translating with string1 longer than string2,\n" +
          "the latter string must not end with a character class",
      );
    }
    while (set2.length < set1.length) {
      set2.push(last);
    }
  }
  const hasClass = elements1.some((element) => element.kind === "class");
  if (complement && hasClass && !(set1.length === set2.length && new Set(set2).size === 1)) {
    throw new SetError(
      "when translating with complemented character classes,\n" +
        "string2 must map all characters in the domain to one",
    );
  }
  return set2;
}

/** The places in the written-out string where `[:upper:]` and `[:lower:]` start. */
function caseClassStarts(elements: readonly SetElement[], fill: number): ReadonlySet<number> {
  const starts = new Set<number>();
  let position = 0;
  for (const element of elements) {
    if (isCaseClass(element)) {
      starts.add(position);
    }
    position += isFill(element) ? fill : elementLength(element);
  }
  return starts;
}

function deleteBytes(bytes: string, codes: ReadonlySet<number>): string {
  return Array.from(bytes)
    .filter((byte) => !codes.has(byte.charCodeAt(0)))
    .join("");
}

/** Leaves out every byte of `codes` that equals the byte before it. */
function squeezeBytes(bytes: string, codes: ReadonlySet<number>): string {
  let previous = "";
  let result = "";
  for (const byte of bytes) {
    if (byte !== previous || !codes.has(byte.charCodeAt(0))) {
      result += byte;
    }
    previous = byte;
  }
  return result;
}
