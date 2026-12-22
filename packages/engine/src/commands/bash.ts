// The shells as programs (ADR 0187): `bash FILE` and `bash -c COMMANDS` run commands in a new
// shell, and `bash` alone starts a new interactive one, which `exit` leaves again. `sh` and `dash`
// are Debian's small shell: the game runs their scripts like bash, but with the messages of dash.

import type { RegisteredCommand } from "../command-registry";
import { openForReading } from "../fs-read";
import type { CommandContext, CommandResult } from "../interpreter";
import type { LookupError } from "../lookup";
import { childShell } from "../session";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { findInPath } from "./eval-source";

/** The exit status of a script that does not exist, cannot run, or after a usage error. */
const NOT_FOUND = 127;
const NOT_EXECUTABLE = 126;
const USAGE_ERROR = 2;

type ShellStyle = "bash" | "dash";

function defineShell(name: string, style: ShellStyle): RegisteredCommand {
  return { name, run: (context) => runShell(context, style) };
}

export const bash = defineShell("bash", "bash");

export const sh = defineShell("sh", "dash");

export const dash = defineShell("dash", "dash");

function runShell(context: CommandContext, style: ShellStyle): CommandResult {
  const { name, args, world, session, shell, stdin, stderr } = context;
  const state = { world, session };
  let index = 0;
  let isCommand = false;
  for (; index < args.length; index += 1) {
    const word = args[index] ?? "";
    if (word === "--" || word === "-") {
      index += 1;
      break;
    }
    if (word === "-c") {
      isCommand = true;
    } else if (/^[-+]./u.test(word)) {
      return { stop: { key: "option-not-simulated", option: word } };
    } else {
      break;
    }
  }
  const [first, ...rest] = args.slice(index);
  if (isCommand) {
    if (first === undefined) {
      stderr(
        style === "bash"
          ? `${name}: -c: option requires an argument\n`
          : `${name}: 0: -c requires an argument\n`,
      );
      return { exitStatus: USAGE_ERROR };
    }
    const [shellName = name, ...positional] = rest;
    const syntaxName = style === "bash" ? `${shellName}: -c` : shellName;
    const script = { text: first, style, name: shellName, syntaxName, args: positional };
    return shell.runScript(script, state);
  }
  if (first !== undefined) {
    const read = readScript(context, first);
    return typeof read === "string"
      ? shell.runScript({ text: read, style, name: first, args: rest }, state)
      : scriptError(context, style, first, read.error);
  }
  switch (stdin.kind) {
    case "text": {
      const script = { text: stdin.text, style, name, args: [], isInput: true };
      return shell.runScript(script, state);
    }
    case "directory":
      stderr(`${name}: read error: Is a directory\n`);
      return { exitStatus: USAGE_ERROR };
    case "terminal":
      return shell.canStartShell && style === "bash"
        ? { exitStatus: 0, session: childShell(session) }
        : { stop: { key: "terminal-input-not-simulated" } };
  }
}

/** The text of the script `file`, which may also be in a directory of `PATH`. */
function readScript(
  { world, session }: CommandContext,
  file: string,
): string | { readonly error: LookupError | "EISDIR" } {
  const isFile = (path: string): boolean => {
    const read = openForReading(world, session, path);
    return read.ok && read.opened.kind === "file";
  };
  const direct = openForReading(world, session, file);
  const path =
    !direct.ok && direct.error === "ENOENT" && !file.includes("/")
      ? findInPath(file, isFile, session)
      : undefined;
  const read = path === undefined ? direct : openForReading(world, session, path);
  if (!read.ok) {
    return { error: read.error };
  }
  return read.opened.kind === "file" ? read.opened.content : { error: "EISDIR" };
}

function scriptError(
  { name, stderr }: CommandContext,
  style: ShellStyle,
  file: string,
  error: LookupError | "EISDIR",
): CommandResult {
  const reason = error === "EISDIR" ? "Is a directory" : LOOKUP_ERROR_MESSAGES[error];
  if (style === "dash") {
    const short = error === "ENOENT" ? "No such file" : reason;
    stderr(`${name}: 0: cannot open ${file}: ${short}\n`);
    return { exitStatus: USAGE_ERROR };
  }
  stderr(`${name}: ${file}: ${reason}\n`);
  return { exitStatus: error === "ENOENT" ? NOT_FOUND : NOT_EXECUTABLE };
}
