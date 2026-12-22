// The bash builtins that give shell variables attributes, following bash 5.2's `setattr.def` and
// `declare.def`: `export` marks variables for the environment of programs, and `declare` (or
// `typeset`) sets and shows variables. The game knows one attribute, export; `declare` with the
// others (`-i`, `-r`, `-a` ...) stops with a game notice.

import { builtinError, defineBuiltin } from "../builtins";
import type { RegisteredCommand } from "../command-registry";
import type { CommandResult } from "../interpreter";
import { makeLocal, type Session, setExported, setVariable } from "../session";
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

/** The variable `name` as `declare -p` writes it, such as `declare -x HOME="/home/alice"`. */
function declaration(session: Session, name: string): string {
  const value = session.variables.get(name);
  const assignment = value === undefined ? "" : `=${doubleQuoted(value)}`;
  return `declare ${session.exported.has(name) ? "-x" : "--"} ${name}${assignment}\n`;
}

/** All exported variables, which `export -p` and `declare -x` list. */
function exportList(session: Session): string {
  return sortedNames(session.exported)
    .map((name) => declaration(session, name))
    .join("");
}

/**
 * Applies the arguments `NAME`, `NAME=VALUE` and `NAME+=VALUE` and gives each variable the export
 * attribute, takes it away or (`undefined`) leaves it. An invalid name writes a message, and the
 * arguments after it still count. With `isLocal` the variables are local to a running function.
 */
function declareVariables(
  session: Session,
  operands: readonly string[],
  isExported: boolean | undefined,
  invalid: (operand: string) => void,
  isLocal = false,
): CommandResult {
  let current = session;
  let exitStatus = 0;
  for (const operand of operands) {
    const [, name = operand, append = "", value] = /^([^=]*?)(\+?)=(.*)$/su.exec(operand) ?? [];
    if (!isVariableName(name)) {
      invalid(operand);
      exitStatus = FAILURE;
      continue;
    }
    current = isLocal ? makeLocal(current, name) : current;
    if (value !== undefined) {
      const before = append === "" ? "" : (current.variables.get(name) ?? "");
      current = setVariable(current, name, before + value);
    }
    if (isExported !== undefined) {
      current = setExported(current, name, isExported);
    }
  }
  return { exitStatus, session: current };
}

export const exportCommand = defineBuiltin({
  name: "export",
  options: ["f", "n", "p"],
  simulated: ["n", "p"],
  usage: "export [-fn] [name[=value] ...] or export -p",
  run: ({ session, name, options, operands, stdout, stderr }) => {
    if (operands.length === 0) {
      stdout(exportList(session));
      return { exitStatus: 0 };
    }
    return declareVariables(session, operands, !options.includes("n"), (operand) => {
      stderr(builtinError(name, `\`${operand}': not a valid identifier`));
    });
  },
});

function defineDeclare(name: string): RegisteredCommand {
  return defineBuiltin({
    name,
    options: Array.from("aAfFgiIlnprtux"),
    simulated: ["p", "x"],
    usage:
      `${name} [-aAfFgiIlnrtux] [name[=value] ...] or ` + `${name} -p [-aAfFilnrtux] [name ...]`,
    run: (invocation) => {
      const { session, options, stdout, stderr } = invocation;
      let operands = invocation.operands;
      let isExported = options.includes("x") ? true : undefined;
      // `+x` takes the attribute away; the option parser leaves such words as operands.
      while (operands[0]?.startsWith("+") === true) {
        if (operands[0] !== "+x") {
          return { stop: { key: "option-not-simulated", option: operands[0] } };
        }
        isExported = false;
        operands = operands.slice(1);
      }
      if (options.includes("p") && operands.length > 0) {
        let exitStatus = 0;
        for (const operand of operands) {
          if (session.variables.has(operand) || session.exported.has(operand)) {
            stdout(declaration(session, operand));
          } else {
            stderr(builtinError(name, `${operand}: not found`));
            exitStatus = FAILURE;
          }
        }
        return { exitStatus };
      }
      if (operands.length === 0) {
        if (isExported === true) {
          stdout(exportList(session));
        } else if (options.includes("p")) {
          const names = sortedNames(new Set([...session.variables.keys(), ...session.exported]));
          stdout(names.map((variable) => declaration(session, variable)).join(""));
        } else {
          stdout(variableList(session));
        }
        return { exitStatus: 0 };
      }
      const invalid = (operand: string): void => {
        stderr(builtinError(name, `\`${operand}': not a valid identifier`));
      };
      // In a function `declare` makes local variables, like `local`.
      return declareVariables(session, operands, isExported, invalid, true);
    },
  });
}

export const declare = defineDeclare("declare");

export const typeset = defineDeclare("typeset");
