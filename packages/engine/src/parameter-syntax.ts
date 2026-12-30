// The syntax of `${name…}` (ADR 0191): which operator follows the name, and where its operands are.
// The lexer reads the operands themselves, because they may hold quotes and expansions.

import type { ParameterOperation, WordPart } from "./lexer";

/**
 * How an operand is read: as a `word` with quotes, as a `quoted` word inside double quotes, in which
 * only `$`, `` ` `` and the backslash count, or as an `arithmetic` expression.
 */
export type OperandStyle = "word" | "quoted" | "arithmetic";

/** Reads the operand at `from` up to one of the characters `stops`, whose offset is `end`. */
export type OperandReader = (
  from: number,
  stops: string,
  style: OperandStyle,
) => { readonly parts: readonly WordPart[]; readonly end: number };

/** An operator with its operands, and the offset after the `}`. */
export interface ReadOperation {
  readonly operation: OperationWithoutSource;
  readonly end: number;
}

type WithoutSource<T> = T extends unknown ? Omit<T, "source"> : never;
export type OperationWithoutSource = WithoutSource<ParameterOperation>;

const PARAMETER = /[A-Za-z_][A-Za-z0-9_]*|[0-9]+|[?$!#@*-]/uy;

/** The name of the parameter that starts at `offset`: a name, a number or a special parameter. */
export function parameterAt(input: string, offset: number): string | undefined {
  PARAMETER.lastIndex = offset;
  return PARAMETER.exec(input)?.[0];
}

/** The operators that look whether a parameter is set. */
const SET_OPERATORS = new Map([
  ["-", "default"],
  ["=", "assign"],
  ["?", "error"],
  ["+", "alternative"],
] as const);

function setOperator(character: string) {
  return [...SET_OPERATORS].find(([operator]) => operator === character)?.[1];
}

/** Reads the operator at `start`, after the name. `quoted`: the `${…}` is in double quotes. */
export function readOperation(
  input: string,
  start: number,
  quoted: boolean,
  readOperand: OperandReader,
): ReadOperation {
  const operator = input.charAt(start);
  const isDoubled = input.charAt(start + 1) === operator;
  const afterOperator = start + (isDoubled ? 2 : 1);
  const checksEmpty = operator === ":";
  const setKind = setOperator(checksEmpty ? input.charAt(start + 1) : operator);
  if (setKind !== undefined) {
    const from = start + (checksEmpty ? 2 : 1);
    const word = readOperand(from, "}", quoted ? "quoted" : "word");
    return { operation: { kind: setKind, checksEmpty, word: word.parts }, end: word.end + 1 };
  }
  switch (operator) {
    case "#":
    case "%": {
      const { parts, end } = readOperand(afterOperator, "}", "word");
      const side = operator === "#" ? "start" : "end";
      return {
        operation: { kind: "remove", side, longest: isDoubled, pattern: parts },
        end: end + 1,
      };
    }
    case "^":
    case ",": {
      const { parts, end } = readOperand(afterOperator, "}", "word");
      const to = operator === "^" ? "upper" : "lower";
      return { operation: { kind: "case", to, all: isDoubled, pattern: parts }, end: end + 1 };
    }
    case "/":
      return readReplacement(input, start + 1, readOperand);
    case ":":
      return readSubstring(input, start + 1, readOperand);
    default:
      // Whatever comes up to the `}` belongs to the bad substitution.
      return { operation: { kind: "bad" }, end: readOperand(start, "}", "word").end + 1 };
  }
}

/** The words, patterns and expressions in `operation`, in which further expansions may stand. */
export function operandsOf(operation: ParameterOperation): readonly WordPart[] {
  switch (operation.kind) {
    case "length":
    case "indirect":
    case "bad":
      return [];
    case "default":
    case "assign":
    case "error":
    case "alternative":
      return operation.word;
    case "remove":
    case "case":
      return operation.pattern;
    case "replace":
      return [...operation.pattern, ...operation.replacement];
    case "substring":
      return [...operation.offset, ...(operation.length ?? [])];
  }
}

function readReplacement(input: string, start: number, readOperand: OperandReader): ReadOperation {
  const marker = input.charAt(start);
  const scope = ({ "/": "all", "#": "start", "%": "end" } as const)[marker] ?? "first";
  const from = scope === "first" ? start : start + 1;
  // A slash right at the start belongs to the pattern: `${path////-}`.
  const startsWithSlash = input.charAt(from) === "/" && scope === "all";
  const pattern = readOperand(startsWithSlash ? from + 1 : from, "/}", "word");
  const slash: readonly WordPart[] = startsWithSlash
    ? [{ kind: "text", text: "/", quoted: true }]
    : [];
  const replacement =
    input.charAt(pattern.end) === "/"
      ? readOperand(pattern.end + 1, "}", "word")
      : { parts: [], end: pattern.end };
  return {
    operation: {
      kind: "replace",
      scope,
      pattern: [...slash, ...pattern.parts],
      replacement: replacement.parts,
    },
    end: replacement.end + 1,
  };
}

function readSubstring(input: string, start: number, readOperand: OperandReader): ReadOperation {
  const offset = readOperand(start, ":}", "arithmetic");
  if (offset.end === start && input.charAt(start) === "}") {
    return { operation: { kind: "bad" }, end: start + 1 };
  }
  const length =
    input.charAt(offset.end) === ":"
      ? readOperand(offset.end + 1, "}", "arithmetic")
      : { parts: undefined, end: offset.end };
  return {
    operation: {
      kind: "substring",
      offset: offset.parts,
      length: length.parts,
      lengthSource: input.slice(offset.end + 1, length.end),
    },
    end: length.end + 1,
  };
}
