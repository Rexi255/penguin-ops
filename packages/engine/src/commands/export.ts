// The bash builtins that give shell variables attributes, following bash 5.2's `setattr.def` and
// `declare.def`: `export` marks variables for the environment of programs, `readonly` protects them
// from changes, `declare` (or `typeset`) sets and shows variables, and `local` makes variables that
// end with the function. The game knows the attributes export and readonly (ADR 0192); `declare` with
// the others (`-i`, `-a` ...) stops with a game notice.

import { type BuiltinDefinition, builtinError, defineBuiltin } from "../builtins";
import type { RegisteredCommand } from "../command-registry";
import type { CommandResult } from "../interpreter";
import {
  assignVariable,
  makeLocal,
  makeReadonly,
  readonlyMessage,
  type Session,
  setExported,
} from "../session";
import { doubleQuoted, quotedIfNeeded } from "./bash-quote";

/** The exit status after a name that is not valid or not set, bash's `EXECUTION_FAILURE`. */
const FAILURE = 1;

/** Whether `name` can name a shell variable, bash's `legal_identifier`. */
export function isVariableName(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/u.test(name);
}

/** Orders variable names like bash, by their bytes. */
export function sortedNames(names: Iterable<string>): readonly string[] {
  return [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** All set variables as `set` and `declare` list them: `NAME=value`, one per line. */
export function variableList(session: Session): string {
  return sortedNames(session.variables.keys())
    .map((name) => `${name}=${quotedIfNeeded(session.variables.get(name) ?? "")}\n`)
    .join("");
}

function isReadonly(session: Session, name: string): boolean {
  return session.readonlyNames?.has(name) === true;
}

/** Whether `name` is set or has an attribute, so that `declare -p` finds it. */
function isDeclared(session: Session, name: string): boolean {
  return session.variables.has(name) || session.exported.has(name) || isReadonly(session, name);
}

/** The variable `name` as `declare -p` writes it, such as `declare -x HOME="/home/alice"`. */
function declaration(session: Session, name: string): string {
  const value = session.variables.get(name);
  const assignment = value === undefined ? "" : `=${doubleQuoted(value)}`;
  const letters = (isReadonly(session, name) ? "r" : "") + (session.exported.has(name) ? "x" : "");
  return `declare -${letters === "" ? "-" : letters} ${name}${assignment}\n`;
}

/** The variables `names` in order as `declare -p` writes them. */
function declarations(session: Session, names: Iterable<string>): string {
  return sortedNames(names)
    .map((name) => declaration(session, name))
    .join("");
}

/** The attributes that a builtin gives (`true`) or takes away (`false`). */
interface Attributes {
  readonly exports?: boolean | undefined;
  readonly protects?: boolean | undefined;
}

/** The names of all variables that have one of the attributes that `attributes` gives. */
function namesWith(session: Session, { exports, protects }: Attributes): ReadonlySet<string> {
  return new Set([
    ...(exports === true ? session.exported : []),
    ...(protects === true ? (session.readonlyNames?.keys() ?? []) : []),
  ]);
}

/**
 * Applies the arguments `NAME`, `NAME=VALUE` and `NAME+=VALUE` and gives each variable the
 * `attributes` or takes them away. `complain` gets bash's message for an argument that is not valid
 * or whose variable is readonly, and the arguments after it still count. With `isLocal`, for `declare`
 * and `local`, the variables are local to a running function.
 */
function declareVariables(
  session: Session,
  operands: readonly string[],
  { exports, protects }: Attributes,
  complain: (kind: "invalid" | "readonly", message: string) => void,
  isLocal = false,
): CommandResult {
  let current = session;
  let exitStatus = 0;
  for (const operand of operands) {
    const [, name = operand, append = "", value] = /^([^=]*?)(\+?)=(.*)$/su.exec(operand) ?? [];
    if (!isVariableName(name)) {
      complain("invalid", `\`${operand}': not a valid identifier`);
      exitStatus = FAILURE;
      continue;
    }
    const started = isLocal ? makeLocal(current, name) : current;
    if (started === undefined || (protects === false && isReadonly(started, name))) {
      complain("readonly", readonlyMessage(name));
      exitStatus = FAILURE;
      continue;
    }
    current = started;
    if (value !== undefined) {
      const before = append === "" ? "" : (current.variables.get(name) ?? "");
      const changed = assignVariable(current, name, before + value);
      if (changed === undefined) {
        complain("readonly", readonlyMessage(name));
        exitStatus = FAILURE;
      }
      current = changed ?? current;
    }
    if (exports !== undefined) {
      current = setExported(current, name, exports);
    }
    if (protects === true) {
      current = makeReadonly(current, name);
    }
  }
  return { exitStatus, session: current };
}

/** `export` and `readonly`, which give one attribute and list the variables that have it. */
function defineAttribute(
  definition: Pick<BuiltinDefinition, "name" | "options" | "simulated" | "usage">,
  attribute: Attributes,
): RegisteredCommand {
  return defineBuiltin({
    ...definition,
    run: ({ session, name, options, operands, stdout, stderr }) => {
      if (operands.length === 0) {
        stdout(declarations(session, namesWith(session, attribute)));
        return { exitStatus: 0 };
      }
      const attributes = options.includes("n") ? { exports: false } : attribute;
      return declareVariables(session, operands, attributes, (kind, message) => {
        // Bash reports a readonly variable here without the name of the builtin.
        stderr(kind === "invalid" ? builtinError(name, message) : `bash: ${message}\n`);
      });
    },
  });
}

export const exportCommand = defineAttribute(
  {
    name: "export",
    options: ["f", "n", "p"],
    simulated: ["n", "p"],
    usage: "export [-fn] [name[=value] ...] or export -p",
  },
  { exports: true },
);

export const readonlyCommand = defineAttribute(
  {
    name: "readonly",
    options: ["a", "A", "f", "p"],
    simulated: ["p"],
    usage: "readonly [-aAf] [name[=value] ...] or readonly -p",
  },
  { protects: true },
);

/** The attributes of `declare -rx` and `declare +rx` and the operands left; or a notice's option. */
function readAttributes(
  options: readonly string[],
  words: readonly string[],
): { readonly attributes: Attributes; readonly operands: readonly string[] } | string {
  let exports = options.includes("x") ? true : undefined;
  let protects = options.includes("r") ? true : undefined;
  let index = 0;
  // `+x` takes the attribute away; the option parser leaves such words as operands.
  for (; words[index]?.startsWith("+") === true; index++) {
    const word = words[index] ?? "";
    if (!/^\+[rx]+$/u.test(word)) {
      return word;
    }
    exports = word.includes("x") ? false : exports;
    protects = word.includes("r") ? false : protects;
  }
  return { attributes: { exports, protects }, operands: words.slice(index) };
}

/** What `declare` and `local` write without a name. */
function listing(session: Session, options: readonly string[], attributes: Attributes): string {
  if (attributes.exports === true || attributes.protects === true) {
    return declarations(session, namesWith(session, attributes));
  }
  if (!options.includes("p")) {
    return variableList(session);
  }
  const names = [
    ...session.variables.keys(),
    ...session.exported,
    ...(session.readonlyNames?.keys() ?? []),
  ];
  return declarations(session, new Set(names));
}

function defineDeclare(name: "declare" | "typeset" | "local", usage: string): RegisteredCommand {
  return defineBuiltin({
    name,
    options: Array.from("aAfFgiIlnprtux"),
    simulated: ["p", "r", "x"],
    usage,
    run: ({ session, options, operands: words, stdout, stderr }) => {
      const locals = name === "local" ? session.locals : undefined;
      if (name === "local" && locals === undefined) {
        stderr(builtinError(name, "can only be used in a function"));
        return { exitStatus: FAILURE };
      }
      const read = readAttributes(options, words);
      if (typeof read === "string") {
        return { stop: { key: "option-not-simulated", option: read } };
      }
      const { attributes, operands } = read;
      if (operands.length === 0) {
        // `local` lists the variables of the function, whatever the options say.
        stdout(
          locals === undefined
            ? listing(session, options, attributes)
            : declarations(session, locals.keys()),
        );
        return { exitStatus: 0 };
      }
      if (options.includes("p")) {
        let exitStatus = 0;
        for (const operand of operands) {
          if (locals === undefined ? isDeclared(session, operand) : locals.has(operand)) {
            stdout(declaration(session, operand));
          } else {
            stderr(builtinError(name, `${operand}: not found`));
            exitStatus = FAILURE;
          }
        }
        return { exitStatus };
      }
      const complain = (_: string, message: string): void => {
        stderr(builtinError(name, message));
      };
      // In a function `declare` makes local variables, like `local`.
      return declareVariables(session, operands, attributes, complain, true);
    },
  });
}

/** The synopsis of `declare` under the name `name`. */
function declareUsage(name: string): string {
  return `${name} [-aAfFgiIlnrtux] [name[=value] ...] or ${name} -p [-aAfFilnrtux] [name ...]`;
}

export const declare = defineDeclare("declare", declareUsage("declare"));

export const typeset = defineDeclare("typeset", declareUsage("typeset"));

export const local = defineDeclare("local", "local [option] name[=value] ...");
