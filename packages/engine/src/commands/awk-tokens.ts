// The tokenizer of `awk` (mawk 1.3.4). A program is a list of tokens with their line numbers for
// messages. A slash starts a regular expression where a value is expected, else it divides.
// mawk works on bytes, so the program text is a string whose characters are the bytes of its
// UTF-8 text (see `awk-bytes.ts`).

/** The words with a meaning of their own. */
const KEYWORDS: ReadonlySet<string> = new Set([
  "BEGIN",
  "END",
  "break",
  "continue",
  "delete",
  "do",
  "else",
  "exit",
  "for",
  "func",
  "function",
  "getline",
  "if",
  "in",
  "next",
  "nextfile",
  "print",
  "printf",
  "return",
  "while",
]);

/** The functions that mawk has itself. */
export const BUILTIN_FUNCTIONS = [
  "atan2",
  "close",
  "cos",
  "exp",
  "fflush",
  "gsub",
  "index",
  "int",
  "length",
  "log",
  "match",
  "mktime",
  "rand",
  "sin",
  "split",
  "sprintf",
  "sqrt",
  "srand",
  "strftime",
  "sub",
  "substr",
  "system",
  "systime",
  "tolower",
  "toupper",
] as const;

export type BuiltinFunction = (typeof BUILTIN_FUNCTIONS)[number];

/** The operators and punctuation, longest first, so the first one that fits wins. */
const SYMBOLS = [
  "**=",
  "&&",
  "||",
  "++",
  "--",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "^=",
  "**",
  "==",
  "<=",
  ">=",
  "!=",
  "!~",
  ">>",
  "{",
  "}",
  "(",
  ")",
  "[",
  "]",
  ";",
  ",",
  "+",
  "-",
  "*",
  "/",
  "%",
  "^",
  "!",
  ">",
  "<",
  "|",
  "?",
  ":",
  "~",
  "$",
  "=",
] as const;

export type AwkToken = { readonly line: number } & (
  | { readonly kind: "number"; readonly value: number; readonly text: string }
  | { readonly kind: "string"; readonly value: string }
  /** `/source/`, with its backslashes. */
  | { readonly kind: "regex"; readonly source: string }
  | { readonly kind: "name"; readonly name: string }
  /** A name with `(` right after it, which calls a function of the program. */
  | { readonly kind: "function-name"; readonly name: string }
  | { readonly kind: "builtin"; readonly name: BuiltinFunction }
  /** A keyword, an operator or punctuation. */
  | { readonly kind: "symbol"; readonly symbol: string }
  | { readonly kind: "newline" }
  | { readonly kind: "end" }
);

/** An error in the program; mawk writes it with the line and exits with status 2. */
export class AwkSyntaxError extends Error {
  constructor(
    readonly line: number,
    message: string,
  ) {
    super(message);
  }
}

/** The escapes of strings. */
const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  "\\": "\\",
  "/": "/",
  a: "\x07",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
  v: "\v",
};

/** Replaces the escapes in `text` as in an awk string; an unknown one stays with its backslash. */
export function unescapeAwk(text: string): string {
  return text.replace(
    /\\(?:([0-7]{1,3})|([^]))/gu,
    (escape: string, octal?: string, other?: string) =>
      octal === undefined
        ? (ESCAPES[other ?? ""] ?? escape)
        : String.fromCodePoint(Number.parseInt(octal, 8) & 0xff),
  );
}

const NUMBER = /^(?:0[xX][0-9a-fA-F]+|(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?)/u;
const WORD = /^[A-Za-z_][A-Za-z_0-9]*/u;

/** Splits `program` into tokens. */
export function tokenizeAwk(program: string): AwkToken[] {
  const tokens: AwkToken[] = [];
  let line = 1;
  let index = 0;
  while (index < program.length) {
    const character = program[index] ?? "";
    if (character === " " || character === "\t" || character === "\r") {
      index++;
      continue;
    }
    if (character === "\\") {
      const end = /^\\\r?\n/u.exec(program.slice(index, index + 3))?.[0];
      if (end !== undefined) {
        index += end.length;
        line++;
        continue;
      }
      throw new AwkSyntaxError(line, "unexpected character '\\'");
    }
    if (character === "#") {
      while (index < program.length && program[index] !== "\n") {
        index++;
      }
      continue;
    }
    if (character === "\n") {
      tokens.push({ kind: "newline", line });
      index++;
      line++;
      continue;
    }
    if (character === '"') {
      const end = closingQuote(program, index + 1, line);
      const source = program.slice(index + 1, end);
      const value = unescapeAwk(source.replace(/\\\r?\n/gu, ""));
      tokens.push({ kind: "string", value, line });
      line += source.split("\n").length - 1;
      index = end + 1;
      continue;
    }
    if (character === "/" && !endsValue(tokens.at(-1))) {
      const end = closingSlash(program, index + 1, line);
      tokens.push({ kind: "regex", source: program.slice(index + 1, end), line });
      index = end + 1;
      continue;
    }
    const rest = program.slice(index, index + 256);
    const number = NUMBER.exec(rest)?.[0];
    if (number !== undefined) {
      tokens.push({ kind: "number", value: Number(number), text: number, line });
      index += number.length;
      continue;
    }
    const word = WORD.exec(rest)?.[0];
    if (word !== undefined) {
      index += word.length;
      tokens.push(wordToken(word, program[index] === "(", line));
      continue;
    }
    const symbol = SYMBOLS.find((candidate) => rest.startsWith(candidate));
    if (symbol === undefined) {
      throw new AwkSyntaxError(line, `unexpected character '${character}'`);
    }
    tokens.push({
      kind: "symbol",
      symbol: symbol === "**" ? "^" : symbol === "**=" ? "^=" : symbol,
      line,
    });
    index += symbol.length;
  }
  tokens.push({ kind: "newline", line }, { kind: "end", line: line + 1 });
  return tokens;
}

function wordToken(word: string, called: boolean, line: number): AwkToken {
  if (KEYWORDS.has(word)) {
    return { kind: "symbol", symbol: word === "func" ? "function" : word, line };
  }
  const builtin = BUILTIN_FUNCTIONS.find((name) => name === word);
  if (builtin !== undefined) {
    return { kind: "builtin", name: builtin, line };
  }
  return { kind: called ? "function-name" : "name", name: word, line };
}

/** Whether `token` ends a value, after which a slash divides. */
function endsValue(token: AwkToken | undefined): boolean {
  switch (token?.kind) {
    case "number":
    case "string":
    case "name":
    case "builtin":
      return true;
    case "symbol":
      return [")", "]", "$", "++", "--"].includes(token.symbol);
    case "regex":
    case "function-name":
    case "newline":
    case "end":
    case undefined:
      return false;
  }
}

function closingQuote(program: string, from: number, line: number): number {
  for (let index = from; index < program.length; index++) {
    const character = program[index];
    if (character === "\\") {
      index++;
    } else if (character === '"') {
      return index;
    } else if (character === "\n") {
      break;
    }
  }
  const text = program.slice(from - 1, from + 9).split("\n")[0] ?? "";
  throw new AwkSyntaxError(line, `runaway string constant ${text} ...`);
}

/** The slash that ends a regular expression; one inside `[...]` belongs to it. */
function closingSlash(program: string, from: number, line: number): number {
  let bracket = -1;
  for (let index = from; index < program.length; index++) {
    const character = program[index];
    if (character === "\n") {
      break;
    }
    if (character === "\\") {
      index++;
    } else if (bracket >= 0) {
      const first = bracket + (program[bracket + 1] === "^" ? 2 : 1);
      const atClass = character === "[" && /^\[[:.=][^\n]*?[:.=]\]/u.exec(program.slice(index));
      if (atClass) {
        index += atClass[0].length - 1;
      } else if (character === "]" && index !== first) {
        bracket = -1;
      }
    } else if (character === "[") {
      bracket = index;
    } else if (character === "/") {
      return index;
    }
  }
  const text = program.slice(from - 1, from + 9).split("\n")[0] ?? "";
  throw new AwkSyntaxError(line, `runaway regular expression ${text} ...`);
}
