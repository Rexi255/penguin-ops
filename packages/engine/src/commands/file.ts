// The command `file` 5.46: says what kind of file each operand is, from its content
// (`file-classify.ts`) and not from its name. A file it cannot open is a line of the output, not an
// error, as in the real program.

import type { RegisteredCommand } from "../command-registry";
import type { FsNode } from "../fs-node";
import type { CommandContext, CommandResult } from "../interpreter";
import { optionErrorMessage, type OptionSpec, parseOptions } from "../options";
import { displayWidth } from "../display-width";
import { hasPermission } from "../permissions";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { lstatPath, statPath } from "./file-details";
import { classifyContent, type FileDescription } from "./file-classify";
import { STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";

const FAILURE = 1;

type FileOption =
  | "brief"
  | "mime"
  | "mime-type"
  | "mime-encoding"
  | "separator"
  | "no-pad"
  | "links"
  | "print0"
  | "other";

/** The option table of file.c's `file_opts.h`; the options of `other` are not simulated. */
const OPTIONS: readonly OptionSpec<FileOption>[] = [
  { id: "other", long: "help", argument: "none" },
  { id: "other", short: "v", long: "version", argument: "none" },
  { id: "other", short: "m", long: "magic-file", argument: "required" },
  { id: "other", short: "z", long: "uncompress", argument: "none" },
  { id: "other", short: "Z", long: "uncompress-noreport", argument: "none" },
  { id: "brief", short: "b", long: "brief", argument: "none" },
  { id: "other", short: "c", long: "checking-printout", argument: "none" },
  { id: "other", short: "e", long: "exclude", argument: "required" },
  { id: "other", long: "exclude-quiet", argument: "required" },
  { id: "other", short: "f", long: "files-from", argument: "required" },
  { id: "separator", short: "F", long: "separator", argument: "required" },
  { id: "mime", short: "i", long: "mime", argument: "none" },
  { id: "other", long: "apple", argument: "none" },
  { id: "other", long: "extension", argument: "none" },
  { id: "mime-type", long: "mime-type", argument: "none" },
  { id: "mime-encoding", long: "mime-encoding", argument: "none" },
  { id: "other", short: "k", long: "keep-going", argument: "none" },
  { id: "other", short: "l", long: "list", argument: "none" },
  { id: "links", short: "L", long: "dereference", argument: "none" },
  { id: "links", short: "h", long: "no-dereference", argument: "none" },
  { id: "other", short: "n", long: "no-buffer", argument: "none" },
  { id: "no-pad", short: "N", long: "no-pad", argument: "none" },
  { id: "print0", short: "0", long: "print0", argument: "none" },
  { id: "other", short: "p", long: "preserve-date", argument: "none" },
  { id: "other", short: "P", long: "parameter", argument: "required" },
  { id: "other", short: "r", long: "raw", argument: "none" },
  { id: "other", short: "s", long: "special-files", argument: "none" },
  { id: "other", short: "S", long: "no-sandbox", argument: "none" },
  { id: "other", short: "C", long: "compile", argument: "none" },
  { id: "other", short: "d", long: "debug", argument: "none" },
  { id: "other", short: "E", argument: "none" },
];

const USAGE =
  "Usage: file [-bcCdEhikLlNnprsSvzZ0] [--apple] [--extension] [--mime-encoding]\n" +
  "            [--mime-type] [-e <testname>] [-F <separator>]  [-f <namefile>]\n" +
  "            [-m <magicfiles>] [-P <parameter=value>] [--exclude-quiet]\n" +
  "            <file> ...\n" +
  "       file -C [-m <magicfiles>]\n" +
  "       file [--help]\n";

export const file: RegisteredCommand = { name: "file", run: runFile };

function runFile(context: CommandContext): CommandResult {
  const { name, args, stdout, stderr } = context;
  const parsed = parseOptions(args, OPTIONS);
  const other = parsed.options.find((option) => option.id === "other");
  if (other !== undefined) {
    return { stop: { key: "option-not-simulated", option: other.name } };
  }
  if (!parsed.ok || parsed.operands.length === 0) {
    stderr((parsed.ok ? "" : optionErrorMessage(name, parsed.error)) + USAGE);
    return { exitStatus: FAILURE };
  }
  const { options, operands } = parsed;
  const has = (id: FileOption) => options.some((option) => option.id === id);
  const separator = options.findLast((option) => option.id === "separator")?.argument ?? ":";
  // `-h`, the default, describes a symbolic link itself.
  const linkOption = options.findLast((option) => option.id === "links")?.name;
  const follow = linkOption === "-L" || linkOption === "--dereference";
  const width = Math.max(...operands.map(displayWidth));
  for (const operand of operands) {
    const description = describe(context, operand, follow);
    if (description === "terminal") {
      return TERMINAL_INPUT;
    }
    const { text, mimeType, encoding } = description;
    let shown = text;
    if (mimeType !== undefined) {
      if (has("mime") || (has("mime-type") && has("mime-encoding"))) {
        shown = `${mimeType}; charset=${encoding}`;
      } else if (has("mime-type")) {
        shown = mimeType;
      } else if (has("mime-encoding")) {
        shown = encoding;
      }
    }
    if (!has("brief")) {
      const shownName = operand === STDIN_OPERAND ? "/dev/stdin" : operand;
      const padding = has("no-pad") ? 0 : Math.max(0, width - displayWidth(shownName));
      stdout(`${shownName}${has("print0") ? "\0" : ""}${separator}${" ".repeat(padding)} `);
    }
    stdout(`${shown}\n`);
  }
  return { exitStatus: 0 };
}

/** A description, or a text that every option shows as it is (no MIME type). */
type Description =
  | FileDescription
  | { readonly text: string; readonly mimeType: undefined; readonly encoding: undefined };

function plain(text: string): Description {
  return { text, mimeType: undefined, encoding: undefined };
}

function describe(
  context: CommandContext,
  operand: string,
  follow: boolean,
): Description | "terminal" {
  const { world, session, stdin } = context;
  if (operand === STDIN_OPERAND) {
    switch (stdin.kind) {
      case "terminal":
        return "terminal";
      case "directory":
        return { text: "directory", mimeType: "inode/directory", encoding: "binary" };
      case "text":
        return classifyContent(stdin.text);
    }
  }
  const found = (follow ? statPath : lstatPath)(world, session, operand);
  if (!found.ok) {
    return plain(`cannot open \`${operand}' (${LOOKUP_ERROR_MESSAGES[found.error]})`);
  }
  const { node } = found;
  const special = specialBits(node);
  switch (node.kind) {
    case "symlink": {
      const broken = statPath(world, session, operand).ok ? "" : "broken ";
      const text = `${broken}symbolic link to ${node.target}`;
      return { text, mimeType: "inode/symlink", encoding: "binary" };
    }
    case "character-device": {
      const text = `${special}character special (${String(node.major)}/${String(node.minor)})`;
      return { text, mimeType: "inode/chardevice", encoding: "binary" };
    }
    case "directory":
      return { text: `${special}directory`, mimeType: "inode/directory", encoding: "binary" };
    case "file": {
      if (node.content !== "" && !hasPermission(node, session.credentials, "read")) {
        const access = hasPermission(node, session.credentials, "write") ? "writable, " : "";
        const execute = hasPermission(node, session.credentials, "execute") ? "executable, " : "";
        return plain(`${special}${access}${execute}regular file, no read permission`);
      }
      const description = classifyContent(node.content);
      return { ...description, text: special + description.text };
    }
  }
}

/** The setuid, setgid and sticky bits, which `file` names first. */
function specialBits(node: FsNode): string {
  const names = [
    [0o4000, "setuid, "],
    [0o2000, "setgid, "],
    [0o1000, "sticky, "],
  ] as const;
  return names.map(([bit, name]) => ((node.mode & bit) === 0 ? "" : name)).join("");
}
