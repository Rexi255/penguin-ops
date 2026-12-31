// The editor `nano` 8.4 of Debian 13 (ADR 0195). The command reads its files, waits while the player
// edits them in the terminal (`editor.ts`), and does what the editor asks for: it writes the text
// with the rights of the user, or closes the file. Every save is an entry of what the player typed
// (ADR 0187), so the input runs again up to the next one.
//
// Messages about files follow nano's `files.c`; they show in the editor, not in the shell.

import type { CommandInvocation } from "../command-registry";
import {
  type EditorOpening,
  type EditorReply,
  type EditorRequest,
  type EditorSession,
  INVALID_POSITION,
  type LinePosition,
  parseLinePosition,
  type SaveRequest,
} from "../editor";
import { countLines, lineCountText, linesOf } from "../editor-text";
import { openForReading } from "../fs-read";
import { hostOf } from "../fs-tree";
import { writeFile } from "../fs-write";
import type { CommandResult } from "../interpreter";
import { lookup } from "../lookup";
import { hasPermission } from "../permissions";
import type { World } from "../world";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { statPath } from "./file-details";
import { STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import { defineUsageCommand, flag, notSimulated, withValue } from "./system-options";
import { WRITE_ERROR_MESSAGES } from "./text-input";

const FAILURE = 1;

type NanoOption =
  | "autoindent"
  | "backup"
  | "breaklonglines"
  | "constantshow"
  | "fill"
  | "help"
  | "ignorercfiles"
  | "linenumbers"
  | "mouse"
  | "nohelp"
  | "nowrap"
  | "rcfile"
  | "restricted"
  | "saveonexit"
  | "smarthome"
  | "softwrap"
  | "syntax"
  | "tabsize"
  | "tabstospaces"
  | "version"
  | "view";

export const nano = defineUsageCommand<NanoOption>({
  name: "nano",
  options: [
    flag("smarthome", "A"),
    flag("backup", "B"),
    flag("tabstospaces", "E"),
    flag("ignorercfiles", "I"),
    flag("restricted", "R"),
    flag("softwrap", "S"),
    withValue("tabsize", "T"),
    flag("version", "V"),
    withValue("syntax", "Y"),
    flag("breaklonglines", "b"),
    flag("constantshow", "c"),
    withValue("rcfile", "f"),
    flag("help", "h"),
    flag("autoindent", "i"),
    flag("linenumbers", "l"),
    flag("mouse", "m"),
    withValue("fill", "r"),
    flag("saveonexit", "t"),
    flag("view", "v"),
    flag("nowrap", "w"),
    flag("nohelp", "x"),
  ],
  // The game has no nanorc files, and long lines do not wrap by default.
  simulated: ["ignorercfiles", "linenumbers", "nowrap"],
  usageErrorStatus: FAILURE,
  usage: () => "Type 'nano -h' for a list of available options.\n",
  run: runNano,
});

/** A file of the command line, read before the first one shows. */
interface OpenedFile extends Pick<EditorOpening, "name" | "text" | "message" | "position"> {
  /** Whether the message says that something is wrong, which nano always shows. */
  readonly isAlert?: boolean;
}

function runNano(context: CommandInvocation<NanoOption>): CommandResult {
  const { stdin, terminal, operands } = context;
  if (operands.includes(STDIN_OPERAND)) {
    return notSimulated(STDIN_OPERAND);
  }
  if (stdin.kind !== "terminal") {
    context.stderr("Standard input is not a terminal\n");
    return { exitStatus: FAILURE };
  }
  if (terminal === undefined) {
    return { stop: { key: "screen-output-not-simulated" } };
  }
  if (stdin.edit === undefined) {
    return TERMINAL_INPUT;
  }
  const files = openFiles(context);
  const lineNumbers = context.options.some(({ id }) => id === "linenumbers");
  let { world } = context;
  for (const [index, { isAlert = false, ...file }] of files.entries()) {
    const several = files.length > 1;
    const count = lineCountText(countLines(linesOf(file.text)));
    const shownName = file.name === "" ? "New Buffer" : file.name.slice(baseStart(file.name));
    const opening: EditorOpening = {
      ...file,
      // With several files nano says which one it shows.
      message: several && !isAlert ? `${shownName} -- ${count}` : file.message,
      lineNumbers,
      isNextFile: index > 0,
      ...(several ? { buffers: { number: 1, total: files.length - index } } : {}),
    };
    world = edit({ ...context, world }, opening, stdin.edit);
  }
  return { exitStatus: 0, world };
}

/** The editor for one file, until the player closes it. Returns the world with what was saved. */
function edit(
  context: CommandInvocation<NanoOption>,
  opening: EditorOpening,
  ask: (session: EditorSession) => EditorRequest,
): World {
  let { world } = context;
  let { name } = opening;
  let request = ask({ opening });
  while (request.kind === "save") {
    const saved = save({ ...context, world }, name, request);
    ({ world } = saved);
    if (saved.reply.kind === "saved") {
      ({ name } = saved.reply);
      if (request.closes) {
        break;
      }
    }
    request = ask({ opening, reply: saved.reply });
  }
  return world;
}

/** Writes the text of a save, unless nano has to ask about its name first. */
function save(
  context: CommandInvocation<NanoOption>,
  current: string,
  request: SaveRequest,
): { readonly world: World; readonly reply: EditorReply } {
  const { world, session, clock } = context;
  const name = withHome(context, request.name);
  const exists = statPath(world, session, name).ok;
  const renames = current !== "" && fullPath(context, name) !== fullPath(context, current);
  if (!request.confirmed && (renames || (current === "" && exists))) {
    return { world, reply: { kind: "unconfirmed", renames, exists } };
  }
  const written = writeFile(
    world,
    session,
    { path: name, text: request.text, mode: "truncate" },
    clock,
  );
  if (!written.ok) {
    const message = `Error writing ${name}: ${WRITE_ERROR_MESSAGES[written.error]}`;
    return { world, reply: { kind: "failed", message } };
  }
  return { world: written.world, reply: { kind: "saved", name } };
}

/** `~` and `~/…` with the home directory; in a prompt no shell expands them. */
function withHome({ session }: CommandInvocation<NanoOption>, name: string): string {
  const home = session.variables.get("HOME");
  return home !== undefined && /^~(?:\/|$)/u.test(name) ? home + name.slice(1) : name;
}

/** Where the last component of a path starts. */
function baseStart(path: string): number {
  return path.lastIndexOf("/") + 1;
}

/** The directory in which `path` names a file, like dirname(3). */
function parentOf(path: string): string {
  const parent = path.slice(0, baseStart(path)).replace(/\/+$/u, "");
  return parent === "" ? (path.startsWith("/") ? "/" : ".") : parent;
}

/** The path with the real path of its directory, to see whether two names mean one file. */
function fullPath({ world, session }: CommandInvocation<NanoOption>, path: string): string {
  const { root } = hostOf(world, session);
  const parent = lookup(root, session.credentials, session.cwd, parentOf(path));
  return parent.ok ? `${parent.path.replace(/\/$/u, "")}/${path.slice(baseStart(path))}` : path;
}

/**
 * Opens the files of the command line, each with the `+LINE,COLUMN` before it. nano leaves out
 * directories and devices; without any file it starts with a new buffer.
 */
function openFiles(context: CommandInvocation<NanoOption>): readonly OpenedFile[] {
  const { operands } = context;
  const files: OpenedFile[] = [];
  let refusal: string | undefined;
  for (let index = 0; index < operands.length; index += 1) {
    let operand = operands[index] ?? "";
    let position: LinePosition | undefined;
    let isInvalid = false;
    if (operand.startsWith("+") && index + 1 < operands.length) {
      position = operand === "+" ? { line: -1, column: 0 } : parseLinePosition(operand.slice(1));
      isInvalid = position === undefined;
      index += 1;
      operand = operands[index] ?? "";
    }
    const opened = openFile(context, operand);
    if (typeof opened === "string") {
      refusal ??= opened;
      continue;
    }
    files.push({
      ...opened,
      ...(isInvalid ? { message: INVALID_POSITION } : {}),
      ...(position === undefined ? {} : { position }),
    });
  }
  const welcome = "Welcome to nano.  For basic help, type Ctrl+G.";
  return files.length > 0 ? files : [{ name: "", text: "", message: refusal ?? welcome }];
}

/** Opens a file, or returns why nano does not open it at all. */
function openFile(context: CommandInvocation<NanoOption>, name: string): OpenedFile | string {
  const { world, session } = context;
  const found = statPath(world, session, name);
  if (found.ok && found.node.kind === "directory") {
    return `"${name}" is a directory`;
  }
  if (found.ok && found.node.kind === "character-device") {
    return `"${name}" is a device file`;
  }
  const problem = directoryProblem(context, parentOf(name));
  if (!found.ok) {
    return { name, text: "", message: problem ?? "New File", isAlert: problem !== undefined };
  }
  const opened = openForReading(world, session, name);
  if (!opened.ok || opened.opened.kind !== "file") {
    // nano forgets the name of a file that it cannot read.
    const reason = opened.ok ? "Is a directory" : LOOKUP_ERROR_MESSAGES[opened.error];
    return { name: "", text: "", message: `Error reading ${name}: ${reason}`, isAlert: true };
  }
  const { content: text } = opened.opened;
  const isWritable = hasPermission(found.node, session.credentials, "write");
  const alert = problem ?? (isWritable ? undefined : `File '${name}' is unwritable`);
  return {
    name,
    text,
    message: alert ?? `Read ${lineCountText(countLines(linesOf(text)))}`,
    isAlert: alert !== undefined,
  };
}

/** What nano says about the directory of a file in which it could not save. */
function directoryProblem(
  { world, session }: CommandInvocation<NanoOption>,
  directory: string,
): string | undefined {
  const found = statPath(world, session, directory);
  if (!found.ok) {
    return found.error === "ENOENT"
      ? `Directory '${directory}' does not exist`
      : `Path '${directory}': ${LOOKUP_ERROR_MESSAGES[found.error]}`;
  }
  if (found.node.kind !== "directory") {
    return `Path '${directory}' is not a directory`;
  }
  return hasPermission(found.node, session.credentials, "execute")
    ? undefined
    : `Path '${directory}' is not accessible`;
}
