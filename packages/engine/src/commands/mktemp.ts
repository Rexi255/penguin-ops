// The coreutils command `mktemp` 9.7: creates an empty file (mode 600) or, with `-d`, a directory
// (mode 700) with a new name and writes the name. The X's at the end of the template become random
// letters and digits. The game's random letters follow from the game time and the names that are
// already taken, so the same game gives the same names (ADR 0008).

import { type CommandInvocation, defineCommand } from "../command-registry";
import { makeDirectory, type MakeDirectoryError, writeFile, type WriteError } from "../fs-write";
import type { CommandResult } from "../interpreter";
import { tryHelpMessage } from "../options";
import { localeQuote } from "../quote";
import { createRandom, type RandomGenerator } from "../random";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { statPath } from "./file-details";
import { fileNameConcat } from "./file-names";

/** The exit status after an error, coreutils' `EXIT_FAILURE`. */
const FAILURE = 1;

const DEFAULT_TEMPLATE = "tmp.XXXXXXXXXX";
const DEFAULT_DIRECTORY = "/tmp";

/** The characters gnulib's `tempname` chooses from. */
const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** The fewest X's a template must have. */
const MINIMUM_X = 3;

type MktempOption =
  "directory" | "quiet" | "dry-run" | "suffix" | "tmpdir" | "prefix" | "help" | "version";

const ERROR_MESSAGES: Readonly<Record<MakeDirectoryError | WriteError, string>> = {
  ...LOOKUP_ERROR_MESSAGES,
  EEXIST: "File exists",
  EISDIR: "Is a directory",
};

export const mktemp = defineCommand<MktempOption>({
  name: "mktemp",
  options: [
    { id: "directory", short: "d", long: "directory", argument: "none" },
    { id: "quiet", short: "q", long: "quiet", argument: "none" },
    { id: "dry-run", short: "u", long: "dry-run", argument: "none" },
    { id: "suffix", long: "suffix", argument: "required" },
    // `-p` needs an argument, `--tmpdir` takes an optional one.
    { id: "tmpdir", short: "p", argument: "required" },
    { id: "tmpdir", long: "tmpdir", argument: "optional" },
    { id: "prefix", short: "t", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["directory", "quiet", "dry-run", "suffix", "tmpdir", "prefix"],
  usageErrorStatus: FAILURE,
  run: runMktemp,
});

function runMktemp(invocation: CommandInvocation<MktempOption>): CommandResult {
  const { world, session, clock, name, options, operands, stdout, stderr } = invocation;
  const has = (id: MktempOption) => options.some((option) => option.id === id);
  const fail = (message: string, tryHelp = false): CommandResult => {
    stderr(`${name}: ${message}\n${tryHelp ? tryHelpMessage(name) : ""}`);
    return { exitStatus: FAILURE };
  };
  if (operands.length > 1) {
    return fail("too many templates", true);
  }
  const template = operands[0] ?? DEFAULT_TEMPLATE;
  const suffixOption = options.findLast((option) => option.id === "suffix")?.argument;
  if (suffixOption !== undefined && !template.endsWith("X")) {
    return fail(`with --suffix, template ${localeQuote(template)} must end in X`);
  }
  const suffixStart = template.lastIndexOf("X") + 1;
  const suffix = suffixOption ?? template.slice(suffixStart);
  const stem = template.slice(0, suffixStart);
  if (suffixOption?.includes("/") === true) {
    return fail(`invalid suffix ${localeQuote(suffix)}, contains directory separator`);
  }
  const xCount = /X*$/u.exec(stem)?.[0].length ?? 0;
  if (xCount < MINIMUM_X) {
    return fail(`too few X's in template ${localeQuote(template)}`);
  }

  // Without a template, the file goes to the directory for temporary files, too.
  const tmpdir = options.findLast((option) => option.id === "tmpdir");
  let pattern = stem.slice(0, -xCount);
  const inDirectory = has("prefix") || tmpdir !== undefined || operands.length === 0;
  if (inDirectory) {
    const variable = session.variables.get("TMPDIR") ?? "";
    let directory = tmpdir?.argument ?? "";
    if (has("prefix")) {
      directory = variable || directory;
      if (template.includes("/")) {
        return fail(`invalid template, ${localeQuote(template)}, contains directory separator`);
      }
    } else {
      directory ||= variable;
      if (template.startsWith("/")) {
        return fail(
          `invalid template, ${localeQuote(template)}; with --tmpdir, it may not be absolute`,
        );
      }
    }
    // The X's keep the name from being empty.
    pattern = fileNameConcat(directory || DEFAULT_DIRECTORY, `${pattern}X`).slice(0, -1);
  }

  const path = freeName(invocation, pattern, xCount, suffix);
  if (has("dry-run")) {
    stdout(`${path}\n`);
    return { exitStatus: 0 };
  }
  const made = has("directory")
    ? makeDirectory(world, session, path, clock, 0o700)
    : writeFile(world, session, { path, text: "", mode: "append", createMode: 0o600 }, clock);
  if (!made.ok) {
    if (has("quiet")) {
      return { exitStatus: FAILURE };
    }
    const kind = has("directory") ? "directory" : "file";
    const shown = localeQuote(pattern + "X".repeat(xCount) + suffix);
    return fail(`failed to create ${kind} via template ${shown}: ${ERROR_MESSAGES[made.error]}`);
  }
  stdout(`${path}\n`);
  return { exitStatus: 0, world: made.world };
}

/** The first random name that no file has yet. */
function freeName(
  { world, session, clock }: CommandInvocation<MktempOption>,
  prefix: string,
  length: number,
  suffix: string,
): string {
  const random = createRandom(Math.floor(clock.now() / 1000) >>> 0);
  let name: string;
  do {
    name = prefix + randomLetters(random, length) + suffix;
  } while (statPath(world, session, name).ok);
  return name;
}

function randomLetters(random: RandomGenerator, length: number): string {
  return Array.from({ length }, () => LETTERS.charAt(random.nextInt(LETTERS.length))).join("");
}
