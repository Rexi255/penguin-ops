// The coreutils command `env` 9.7: changes the environment and runs a program in it, or writes
// the environment if no program is named. A program finds only what is in its environment, so
// variables that the shell did not export are gone below `env`. The options for signals, `-S`
// and `-v` are not simulated.

import { defineCommand } from "../command-registry";
import type { CommandInvocation } from "../command-registry";
import { hostOf } from "../fs-tree";
import type { CommandResult } from "../interpreter";
import { lookup } from "../lookup";
import { tryHelpMessage } from "../options";
import { hasPermission } from "../permissions";
import { localeQuote } from "../quote";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { programEnvironment } from "./printenv";

/** The exit status when `env` itself fails, `EXIT_CANCELED`. */
const CANCELED = 125;

/** The exit status when the program does not exist, `EXIT_ENOENT`. */
const NOT_FOUND = 127;

export const env = defineCommand({
  name: "env",
  options: [
    { id: "argv0", short: "a", long: "argv0", argument: "required" },
    { id: "ignore-environment", short: "i", long: "ignore-environment", argument: "none" },
    { id: "null", short: "0", long: "null", argument: "none" },
    { id: "unset", short: "u", long: "unset", argument: "required" },
    { id: "chdir", short: "C", long: "chdir", argument: "required" },
    { id: "default-signal", long: "default-signal", argument: "optional" },
    { id: "ignore-signal", long: "ignore-signal", argument: "optional" },
    { id: "block-signal", long: "block-signal", argument: "optional" },
    { id: "list-signal-handling", long: "list-signal-handling", argument: "none" },
    { id: "debug", short: "v", long: "debug", argument: "none" },
    { id: "split-string", short: "S", long: "split-string", argument: "required" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["ignore-environment", "null", "unset", "chdir"],
  order: "require-order",
  usageErrorStatus: CANCELED,
  run: (invocation) => {
    const { world, session, options, operands, stdin, stdout } = invocation;
    const has = (id: string): boolean => options.some((option) => option.id === id);
    const startsEmpty = has("ignore-environment") || operands[0] === "-";
    let words = operands[0] === "-" ? operands.slice(1) : operands;

    const environment = new Map(startsEmpty ? [] : programEnvironment(session, "env"));
    for (const option of options) {
      if (option.id === "unset") {
        const name = option.argument ?? "";
        if (name === "" || name.includes("=")) {
          return fail(invocation, `cannot unset ${localeQuote(name)}: Invalid argument\n`);
        }
        environment.delete(name);
      }
    }
    while (words[0]?.includes("=") === true) {
      const equals = words[0].indexOf("=");
      environment.set(words[0].slice(0, equals), words[0].slice(equals + 1));
      words = words.slice(1);
    }

    const end = has("null") ? "\0" : "\n";
    const directory = options.findLast((option) => option.id === "chdir")?.argument;
    const [program, ...args] = words;
    if (program === undefined) {
      if (directory !== undefined) {
        const message = "must specify command with --chdir (-C)\n";
        return fail(invocation, message + tryHelpMessage(invocation.name));
      }
      stdout([...environment].map(([name, value]) => `${name}=${value}${end}`).join(""));
      return { exitStatus: 0 };
    }
    if (has("null")) {
      const message = "cannot specify --null (-0) with command\n";
      return fail(invocation, message + tryHelpMessage(invocation.name));
    }
    let cwd = session.cwd;
    if (directory !== undefined) {
      const { credentials } = session;
      const found = lookup(hostOf(world, session).root, credentials, cwd, directory);
      const error = !found.ok
        ? found.error
        : found.node.kind !== "directory"
          ? "ENOTDIR"
          : hasPermission(found.node, credentials, "execute")
            ? undefined
            : "EACCES";
      if (error !== undefined || !found.ok) {
        const reason = LOOKUP_ERROR_MESSAGES[error ?? "ENOENT"];
        const quoted = localeQuote(directory);
        return fail(invocation, `cannot change directory to ${quoted}: ${reason}\n`);
      }
      cwd = found.path;
    }
    const child = invocation.runCommand({
      name: program,
      args,
      world,
      stdin,
      session: {
        ...session,
        cwd,
        variables: environment,
        exported: new Set([...environment.keys(), "_"]),
      },
    });
    switch (child.kind) {
      case "exit":
        return { exitStatus: child.exitStatus, world: child.world };
      case "not-found":
        invocation.stderr(
          `${invocation.name}: ${localeQuote(program)}: No such file or directory\n`,
        );
        return { exitStatus: NOT_FOUND };
      case "stop":
        return child.stop;
    }
  },
});

function fail(invocation: CommandInvocation, message: string): CommandResult {
  invocation.stderr(`${invocation.name}: ${message}`);
  return { exitStatus: CANCELED };
}
