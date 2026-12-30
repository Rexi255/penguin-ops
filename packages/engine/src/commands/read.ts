// The bash builtin `read` (ADR 0187), following bash 5.2's `read.def`: takes one line of standard
// input, splits it at the characters of `IFS` and puts the parts into variables. From the terminal
// it waits until the player types the line.

import { legalNumber } from "../bash-number";
import { builtinError, defineBuiltin } from "../builtins";
import type { StandardInput } from "../interpreter";
import { assignVariable, DEFAULT_IFS, readonlyMessage, type Session } from "../session";
import { isVariableName } from "./export";

/** One character of the line, and whether a backslash keeps it from ending a field. */
interface ReadChar {
  readonly c: string;
  readonly escaped: boolean;
}

/** What `read` took from its input, and whether the delimiter ended it. */
interface ReadLine {
  readonly chars: readonly ReadChar[];
  readonly isComplete: boolean;
}

export const read = defineBuiltin({
  name: "read",
  options: Array.from("adeinNprstu"),
  withArgument: Array.from("adinNptu"),
  simulated: ["d", "n", "N", "p", "r", "s"],
  usage:
    "read [-ers] [-a array] [-d delim] [-i text] [-n nchars] [-N nchars] [-p prompt] " +
    "[-t timeout] [-u fd] [name ...]",
  run: ({ session, name, options, optionArguments, operands, stdin, stderr }) => {
    const exact = options.findLast((letter) => letter === "n" || letter === "N");
    const count = exact === undefined ? undefined : optionArguments.get(exact);
    const limit = count === undefined ? undefined : legalNumber(count);
    if (count !== undefined && (limit === undefined || limit < 0n)) {
      stderr(builtinError(name, `${count}: invalid number`));
      return { exitStatus: 1 };
    }
    const invalid = operands.find((operand) => !isVariableName(operand));
    if (invalid !== undefined) {
      stderr(builtinError(name, `\`${invalid}': not a valid identifier`));
      return { exitStatus: 1 };
    }
    if (stdin.kind === "directory") {
      stderr(builtinError(name, "read error: 0: Is a directory"));
      return { exitStatus: 1 };
    }
    if (stdin.kind === "terminal") {
      if (stdin.readLine === undefined) {
        return { stop: { key: "terminal-input-not-simulated" } };
      }
      stderr(optionArguments.get("p") ?? "");
    }
    const delimiter = Array.from(optionArguments.get("d") ?? "\n")[0] ?? "\0";
    const line = readChars(stdin, {
      delimiter: exact === "N" ? undefined : delimiter,
      limit: limit === undefined ? Infinity : Number(limit),
      raw: options.includes("r"),
      hidden: options.includes("s"),
    });
    const names = operands.length === 0 ? ["REPLY"] : operands;
    const values =
      exact === "N"
        ? names.map((_, index) => (index === 0 ? textOf(line.chars) : ""))
        : operands.length === 0
          ? [textOf(line.chars)]
          : fieldsOf(session, operands.length, line.chars);
    let current = session;
    for (const [index, variable] of names.entries()) {
      const changed = assignVariable(current, variable, values[index] ?? "");
      if (changed === undefined) {
        stderr(`bash: ${readonlyMessage(variable)}\n`);
        return { exitStatus: 1, session: current };
      }
      current = changed;
    }
    return { exitStatus: line.isComplete ? 0 : 1, session: current };
  },
});

/** How `readChars` reads. */
interface ReadMode {
  /** The character that ends the line; none with `-N`. */
  readonly delimiter: string | undefined;
  readonly limit: number;
  readonly raw: boolean;
  readonly hidden: boolean;
}

/**
 * Reads characters up to the delimiter or the limit. Without `-r` a backslash keeps the next
 * character as it is, and a backslash before a line break continues the line.
 */
function readChars(stdin: StandardInput, mode: ReadMode): ReadLine {
  const chars: ReadChar[] = [];
  if (mode.limit === 0) {
    return { chars, isComplete: true };
  }
  const nextChar = characterReader(stdin, mode.hidden);
  let escaped = false;
  for (;;) {
    const c = nextChar();
    if (c === undefined) {
      return { chars, isComplete: false };
    }
    if (escaped) {
      escaped = false;
      if (c !== "\n") {
        chars.push({ c, escaped: true });
      }
    } else if (c === "\\" && !mode.raw) {
      escaped = true;
      continue;
    } else if (c === mode.delimiter) {
      return { chars, isComplete: true };
    } else {
      chars.push({ c, escaped: false });
    }
    if (chars.length >= mode.limit) {
      return { chars, isComplete: true };
    }
  }
}

/** Returns a function that takes one character of the input after the other, `undefined` at its end. */
function characterReader(stdin: StandardInput, hidden: boolean): () => string | undefined {
  switch (stdin.kind) {
    case "terminal": {
      // The rest of a typed line that `read` does not need is lost.
      let rest = "";
      return () => {
        if (rest === "") {
          const line = stdin.readLine?.({ hidden });
          if (line === undefined) {
            return undefined;
          }
          rest = `${line}\n`;
        }
        const [c = ""] = rest;
        rest = rest.slice(c.length);
        return c;
      };
    }
    case "text":
      return () => {
        const c = stdin.consume?.((rest) => ((rest.codePointAt(0) ?? 0) > 0xffff ? 2 : 1)) ?? "";
        return c === "" ? undefined : c;
      };
    case "directory":
      return () => undefined;
  }
}

/**
 * Splits the line like bash into `count` texts: each variable gets one field, the last one the rest
 * of the line.
 */
function fieldsOf(session: Session, count: number, chars: readonly ReadChar[]): readonly string[] {
  const ifs = session.variables.get("IFS") ?? DEFAULT_IFS;
  const isSeparator = (char: ReadChar | undefined): boolean =>
    char !== undefined && !char.escaped && ifs.includes(char.c);
  const isBlank = (char: ReadChar | undefined): boolean =>
    isSeparator(char) && DEFAULT_IFS.includes(char?.c ?? "");
  let position = 0;
  const skipBlanks = (): void => {
    while (isBlank(chars[position])) {
      position += 1;
    }
  };
  const takeField = (): readonly ReadChar[] => {
    const start = position;
    while (position < chars.length && !isSeparator(chars[position])) {
      position += 1;
    }
    const field = chars.slice(start, position);
    skipBlanks();
    if (isSeparator(chars[position])) {
      position += 1;
      skipBlanks();
    }
    return field;
  };
  skipBlanks();
  const fields = Array.from({ length: count - 1 }, () => textOf(takeField()));
  const restStart = position;
  const field = takeField();
  let end = chars.length;
  while (end > restStart && isBlank(chars[end - 1])) {
    end -= 1;
  }
  const rest = position >= chars.length ? field : chars.slice(restStart, end);
  return [...fields, textOf(rest)];
}

function textOf(chars: readonly ReadChar[]): string {
  return chars.map(({ c }) => c).join("");
}
