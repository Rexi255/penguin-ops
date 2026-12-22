// The bash builtins `alias` and `unalias` (ADR 0187), following bash 5.2's `alias.def`: a short
// name for a command. The parser replaces the name at the start of a command; only the interactive
// shell does so, a script has no aliases.

import { BUILTIN_USAGE_STATUS, builtinError, defineBuiltin } from "../builtins";
import type { Session } from "../session";
import { sortedNames } from "./export";

/** An alias as `alias` writes it and `command -v` shows it: `alias ll='ls -l'`. */
export function aliasDefinition(name: string, value: string): string {
  return `alias ${name}='${value.replaceAll("'", "'\\''")}'`;
}

export const alias = defineBuiltin({
  name: "alias",
  options: ["p"],
  simulated: ["p"],
  usage: "alias [-p] [name[=value] ... ]",
  run: ({ session, name, options, operands, stdout, stderr }) => {
    const aliases = new Map(session.aliases);
    const show = (alias: string): void => {
      stdout(`${aliasDefinition(alias, aliases.get(alias) ?? "")}\n`);
    };
    if (operands.length === 0 || options.length > 0) {
      sortedNames(aliases.keys()).forEach(show);
    }
    let exitStatus = 0;
    for (const operand of operands) {
      const equals = operand.indexOf("=");
      if (equals > 0) {
        const alias = operand.slice(0, equals);
        if (/[\s/$`"'\\|&;()<>]/u.test(alias)) {
          stderr(builtinError(name, `\`${alias}': invalid alias name`));
          exitStatus = 1;
        } else {
          aliases.set(alias, operand.slice(equals + 1));
        }
      } else if (aliases.has(operand)) {
        show(operand);
      } else {
        stderr(builtinError(name, `${operand}: not found`));
        exitStatus = 1;
      }
    }
    return { exitStatus, session: { ...session, aliases } };
  },
});

export const unalias = defineBuiltin({
  name: "unalias",
  options: ["a"],
  simulated: ["a"],
  usage: "unalias [-a] name [name ...]",
  run: ({ session, name, options, operands, stderr }) => {
    if (options.length > 0) {
      return { exitStatus: 0, session: withoutAliases(session) };
    }
    if (operands.length === 0) {
      stderr("unalias: usage: unalias [-a] name [name ...]\n");
      return { exitStatus: BUILTIN_USAGE_STATUS };
    }
    const aliases = new Map(session.aliases);
    let exitStatus = 0;
    for (const operand of operands) {
      if (!aliases.delete(operand)) {
        stderr(builtinError(name, `${operand}: not found`));
        exitStatus = 1;
      }
    }
    return { exitStatus, session: { ...session, aliases } };
  },
});

function withoutAliases(session: Session): Session {
  return { ...session, aliases: new Map<string, string>() };
}
