// `diff` of diffutils 3.10: writes the lines that differ between two files, or compares two
// directories entry by entry (`-r` with their subdirectories). `diff-lines.ts` finds the
// changes, `diff-output.ts` writes them: the normal format, `-u` and `-c` with context, `-y` in
// two columns. `-q` and `-s` only report whether files differ. `-i`, `-w`, `-b`, `-Z`, `-E`,
// `-B` and `--strip-trailing-cr` ignore small differences, `-N` treats missing files as empty,
// `-x` leaves names out and `--label` replaces the names in the headers. The exit status is 0 if
// the inputs are the same, 1 if they differ and 2 after an error.
//
// Not simulated are the formats for `ed` and RCS, colours, tab options and the format strings.

import { utcCalendarTime } from "../calendar";
import { compareNames } from "../collation";
import type { CommandInvocation } from "../command-registry";
import type { FsNode } from "../fs-node";
import { openDirectory, openForReading } from "../fs-read";
import { hostOf } from "../fs-tree";
import type { CommandResult } from "../interpreter";
import { lookup, nodeAtCanonicalPath } from "../lookup";
import { type OptionSpec, type ParsedOption, parseOptions } from "../options";
import { splitPath } from "../path";
import { shellQuote } from "../quote";
import { type Change, compareLines, identicalEnds } from "./diff-lines";
import {
  columnFormat,
  contextFormat,
  type DiffText,
  type Hunk,
  normalFormat,
  unifiedFormat,
} from "./diff-output";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { fileNameConcat, lastComponent, stripTrailingSlashes } from "./file-names";
import { compileFnmatch, type NameMatcher } from "./find-fnmatch";
import { STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import { defineUsageCommand } from "./usage-command";

const SAME = 0;
const DIFFERENT = 1;
const TROUBLE = 2;

type DiffOption =
  | "binary"
  | "brief"
  | "color"
  | "context"
  | "context-lines"
  | "digit"
  | "ed"
  | "exclude"
  | "exclude-from"
  | "expand-tabs"
  | "format"
  | "forward-ed"
  | "from-file"
  | "help"
  | "horizon-lines"
  | "ifdef"
  | "ignore-all-space"
  | "ignore-blank-lines"
  | "ignore-case"
  | "ignore-file-name-case"
  | "ignore-matching-lines"
  | "ignore-space-change"
  | "ignore-tab-expansion"
  | "ignore-trailing-space"
  | "inhibit-hunk-merge"
  | "initial-tab"
  | "label"
  | "left-column"
  | "minimal"
  | "new-file"
  | "no-dereference"
  | "normal"
  | "paginate"
  | "palette"
  | "rcs"
  | "recursive"
  | "report-identical-files"
  | "show-c-function"
  | "show-function-line"
  | "side-by-side"
  | "speed-large-files"
  | "starting-file"
  | "strip-trailing-cr"
  | "suppress-blank-empty"
  | "suppress-common-lines"
  | "tabsize"
  | "text"
  | "to-file"
  | "unidirectional-new-file"
  | "unified"
  | "unified-lines"
  | "version"
  | "width";

const none = (id: DiffOption, long: string, short?: string): OptionSpec<DiffOption> =>
  short === undefined ? { id, long, argument: "none" } : { id, long, short, argument: "none" };
const required = (id: DiffOption, long: string, short?: string): OptionSpec<DiffOption> =>
  short === undefined
    ? { id, long, argument: "required" }
    : { id, long, short, argument: "required" };

const OPTIONS: readonly OptionSpec<DiffOption>[] = [
  none("binary", "binary"),
  none("brief", "brief", "q"),
  required("format", "changed-group-format"),
  { id: "color", long: "color", argument: "optional" },
  { id: "context", short: "c", argument: "none" },
  { id: "context-lines", short: "C", argument: "required" },
  { id: "context-lines", long: "context", argument: "optional" },
  none("ed", "ed", "e"),
  required("exclude", "exclude", "x"),
  required("exclude-from", "exclude-from", "X"),
  none("expand-tabs", "expand-tabs", "t"),
  none("forward-ed", "forward-ed", "f"),
  required("from-file", "from-file"),
  none("help", "help"),
  required("horizon-lines", "horizon-lines"),
  required("ifdef", "ifdef", "D"),
  none("ignore-all-space", "ignore-all-space", "w"),
  none("ignore-blank-lines", "ignore-blank-lines", "B"),
  none("ignore-case", "ignore-case", "i"),
  none("ignore-file-name-case", "ignore-file-name-case"),
  required("ignore-matching-lines", "ignore-matching-lines", "I"),
  none("ignore-space-change", "ignore-space-change", "b"),
  none("ignore-tab-expansion", "ignore-tab-expansion", "E"),
  none("ignore-trailing-space", "ignore-trailing-space", "Z"),
  none("inhibit-hunk-merge", "inhibit-hunk-merge"),
  none("initial-tab", "initial-tab", "T"),
  required("label", "label", "L"),
  none("left-column", "left-column"),
  required("format", "line-format"),
  none("minimal", "minimal", "d"),
  none("new-file", "new-file", "N"),
  required("format", "new-group-format"),
  required("format", "new-line-format"),
  none("no-dereference", "no-dereference"),
  none("ignore-file-name-case", "no-ignore-file-name-case"),
  none("normal", "normal"),
  required("format", "old-group-format"),
  required("format", "old-line-format"),
  none("paginate", "paginate", "l"),
  required("palette", "palette"),
  none("rcs", "rcs", "n"),
  none("recursive", "recursive", "r"),
  none("report-identical-files", "report-identical-files", "s"),
  none("show-c-function", "show-c-function", "p"),
  required("show-function-line", "show-function-line", "F"),
  none("side-by-side", "side-by-side", "y"),
  none("speed-large-files", "speed-large-files", "H"),
  required("starting-file", "starting-file", "S"),
  none("strip-trailing-cr", "strip-trailing-cr"),
  none("suppress-blank-empty", "suppress-blank-empty"),
  none("suppress-common-lines", "suppress-common-lines"),
  required("tabsize", "tabsize"),
  none("text", "text", "a"),
  required("to-file", "to-file"),
  required("format", "unchanged-group-format"),
  required("format", "unchanged-line-format"),
  none("unidirectional-new-file", "unidirectional-new-file", "P"),
  { id: "unified", short: "u", argument: "none" },
  { id: "unified-lines", short: "U", argument: "required" },
  { id: "unified-lines", long: "unified", argument: "optional" },
  none("version", "version", "v"),
  required("width", "width", "W"),
  ...Array.from("0123456789", (short): OptionSpec<DiffOption> => ({
    id: "digit",
    short,
    argument: "none",
  })),
];

export const diff = defineUsageCommand<DiffOption>({
  name: "diff",
  options: OPTIONS,
  // There are no symbolic links, and the comparison is always minimal, so `--no-dereference`
  // and `-d` change nothing.
  simulated: [
    "brief",
    "context",
    "context-lines",
    "digit",
    "exclude",
    "ignore-all-space",
    "ignore-blank-lines",
    "ignore-case",
    "ignore-space-change",
    "ignore-tab-expansion",
    "ignore-trailing-space",
    "label",
    "left-column",
    "minimal",
    "new-file",
    "no-dereference",
    "normal",
    "recursive",
    "report-identical-files",
    "side-by-side",
    "strip-trailing-cr",
    "suppress-common-lines",
    "text",
    "unified",
    "unified-lines",
    "width",
  ],
  usageErrorStatus: TROUBLE,
  usage: (name) => tryHelp(name),
  checkOption,
  run: (invocation) => new Diff(invocation).run(),
});

/** diff.c's `try_help`. */
function tryHelp(name: string): string {
  return `${name}: Try '${name} --help' for more information.\n`;
}

function checkOption({ id, argument }: ParsedOption<DiffOption>): string | undefined {
  if (argument === undefined || /^\+?[0-9]+$/u.test(argument)) {
    return id === "width" && Number(argument) === 0
      ? `invalid width ‘${argument ?? ""}’`
      : undefined;
  }
  if (id === "context-lines" || id === "unified-lines") {
    return `invalid context length ‘${argument}’`;
  }
  return id === "width" ? `invalid width ‘${argument}’` : undefined;
}

/** How the changes are written. */
type Style = "normal" | "context" | "unified" | "columns";

/** Which white space does not count, from diff.h's `DIFF_white_space`. */
type WhiteSpace = "all" | "change" | "trailing" | "none";

interface Settings {
  readonly style: Style;
  readonly context: number;
  readonly whiteSpace: WhiteSpace;
  readonly expandTabs: boolean;
  readonly labels: readonly string[];
  readonly excluded: readonly NameMatcher[];
  readonly width: number;
}

const DEFAULT_CONTEXT = 3;
const DEFAULT_WIDTH = 130;

/** diff's `specify_style` and the numbers of context lines; "conflict" for two styles. */
function readSettings(options: readonly ParsedOption<DiffOption>[]): Settings | "conflict" {
  let style: Style | undefined;
  let context = -1;
  let digits = "";
  const styles = new Set<Style>();
  for (const { id, name, argument } of options) {
    if (id === "digit") {
      digits += name.slice(1);
    } else if (id === "normal") {
      style = "normal";
      styles.add(style);
    } else if (id === "side-by-side") {
      style = "columns";
      styles.add(style);
    } else if (["context", "context-lines", "unified", "unified-lines"].includes(id)) {
      style = id.startsWith("context") ? "context" : "unified";
      styles.add(style);
      context = Math.max(context, argument === undefined ? DEFAULT_CONTEXT : Number(argument));
    }
  }
  if (styles.size > 1) {
    return "conflict";
  }
  const has = (id: DiffOption): boolean => options.some((option) => option.id === id);
  const values = (id: DiffOption): string[] =>
    options.filter((option) => option.id === id).map((option) => option.argument ?? "");
  let whiteSpace: WhiteSpace = "none";
  if (has("ignore-all-space")) {
    whiteSpace = "all";
  } else if (has("ignore-space-change")) {
    whiteSpace = "change";
  } else if (has("ignore-trailing-space")) {
    whiteSpace = "trailing";
  }
  return {
    style: style ?? "normal",
    context: digits === "" ? context : Number(digits),
    whiteSpace,
    expandTabs: has("ignore-tab-expansion"),
    labels: values("label"),
    excluded: values("exclude").map((pattern) => compileFnmatch(pattern)),
    width: Number(values("width").at(-1) ?? DEFAULT_WIDTH),
  };
}

/** One side of a comparison. */
type Side =
  | { readonly kind: "file"; readonly name: string; readonly text: string; readonly mtime: number }
  | { readonly kind: "directory"; readonly name: string }
  /** No file has the name; `-N` treats it as an empty one from 1970. */
  | { readonly kind: "missing"; readonly name: string }
  | { readonly kind: "failed"; readonly name: string; readonly message: string };

/** Standard input is the terminal, or the comparison is too long: the game stops. */
class DiffStop extends Error {
  constructor(readonly result: CommandResult) {
    super("diff stops");
  }
}

class Diff {
  private settings: Settings = {
    style: "normal",
    context: 0,
    whiteSpace: "none",
    expandTabs: false,
    labels: [],
    excluded: [],
    width: DEFAULT_WIDTH,
  };

  constructor(private readonly invocation: CommandInvocation<DiffOption>) {}

  run(): CommandResult {
    const { name, args, operands, options, stderr } = this.invocation;
    const usageError = (message: string): CommandResult => {
      stderr(`${name}: ${message}\n${tryHelp(name)}`);
      return { exitStatus: TROUBLE };
    };
    const settings = readSettings(options);
    if (settings === "conflict") {
      return usageError("conflicting output style options");
    }
    this.settings = settings;
    if (settings.labels.length > 2) {
      stderr(`${name}: too many file label options\n`);
      return { exitStatus: TROUBLE };
    }
    const [first, second, extra] = operands;
    if (first === undefined || second === undefined) {
      return usageError(`missing operand after ‘${args.at(-1) ?? name}’`);
    }
    if (extra !== undefined) {
      return usageError(`extra operand ‘${extra}’`);
    }
    try {
      return { exitStatus: this.compareOperands(first, second) };
    } catch (failure) {
      if (failure instanceof DiffStop) {
        return failure.result;
      }
      throw failure;
    }
  }

  private has(id: DiffOption): boolean {
    return this.invocation.options.some((option) => option.id === id);
  }

  private message(text: string): void {
    this.invocation.stderr(`${this.invocation.name}: ${text}\n`);
  }

  /** The two operands: a file is compared with the file of its name in a directory. */
  private compareOperands(first: string, second: string): number {
    let left = this.open(first);
    let right = this.open(second);
    if (first === second && left.kind === "file") {
      right = left;
    }
    if (left.kind === "directory" && (right.kind === "file" || right.kind === "missing")) {
      if (second === STDIN_OPERAND) {
        this.message("cannot compare '-' to a directory");
        return TROUBLE;
      }
      left = right.kind === "file" ? this.open(inDirectory(first, second)) : left;
    } else if (right.kind === "directory" && left.kind === "file") {
      if (first === STDIN_OPERAND) {
        this.message("cannot compare '-' to a directory");
        return TROUBLE;
      }
      right = this.open(inDirectory(second, first));
    }
    const newFile = this.has("new-file") && !(left.kind === "missing" && right.kind === "missing");
    let failed = false;
    for (const side of [left, right]) {
      if (side.kind === "failed" || (side.kind === "missing" && !newFile)) {
        this.message(`${side.name}: ${failureOf(side)}`);
        failed = true;
      }
    }
    return failed ? TROUBLE : this.compareSides(left, right, false);
  }

  /** What is at `name`: standard input for `-`, a file, a directory or nothing. */
  private open(name: string): Side {
    const { world, session, stdin, clock } = this.invocation;
    const host = hostOf(world, session);
    if (name === STDIN_OPERAND) {
      switch (stdin.kind) {
        case "terminal":
          throw new DiffStop(TERMINAL_INPUT);
        case "directory":
          return { kind: "directory", name };
        case "text": {
          const { file } = stdin;
          const node =
            file === undefined
              ? undefined
              : nodeAtCanonicalPath(host.root, splitPath(file.path).components);
          return { kind: "file", name, text: stdin.text, mtime: node?.mtime ?? clock.now() };
        }
      }
    }
    const found = lookup(host.root, session.credentials, session.cwd, name);
    if (!found.ok) {
      return found.error === "ENOENT"
        ? { kind: "missing", name }
        : { kind: "failed", name, message: LOOKUP_ERROR_MESSAGES[found.error] };
    }
    if (found.node.kind === "directory") {
      return { kind: "directory", name };
    }
    const opened = openForReading(world, session, name);
    if (!opened.ok) {
      return { kind: "failed", name, message: LOOKUP_ERROR_MESSAGES[opened.error] };
    }
    return { kind: "file", name, text: found.node.content, mtime: found.node.mtime };
  }

  /** diff.c's `compare_files` after both sides are known; `nested` is true inside directories. */
  private compareSides(left: Side, right: Side, nested: boolean): number {
    if (left.kind === "directory" || right.kind === "directory") {
      const other = left.kind === "directory" ? right : left;
      if (other.kind === "file") {
        this.invocation.stdout(
          `File ${shown(left.name)} is a ${typeOf(left)} while file ${shown(right.name)} is a ${typeOf(right)}\n`,
        );
        return DIFFERENT;
      }
      if (nested && !this.has("recursive")) {
        this.invocation.stdout(
          `Common subdirectories: ${shown(left.name)} and ${shown(right.name)}\n`,
        );
        return SAME;
      }
      return this.compareDirectories(left.name, right.name);
    }
    return this.compareFiles(asFile(left), asFile(right), nested);
  }

  /** dir.c's `diff_dirs`: the entries of both directories in the order of their names. */
  private compareDirectories(left: string, right: string): number {
    const leftEntries = this.entries(left);
    const rightEntries = this.entries(right);
    if (leftEntries === undefined || rightEntries === undefined) {
      return TROUBLE;
    }
    let status = SAME;
    const names = [...new Set([...leftEntries.keys(), ...rightEntries.keys()])].sort(compareNames);
    for (const name of names) {
      const inLeft = leftEntries.has(name);
      if (!(inLeft && rightEntries.has(name)) && !this.has("new-file")) {
        this.invocation.stdout(`Only in ${shown(inLeft ? left : right)}: ${shown(name)}\n`);
        status = Math.max(status, DIFFERENT);
        continue;
      }
      const sides = [
        this.open(fileNameConcat(left, name)),
        this.open(fileNameConcat(right, name)),
      ] as const;
      const failures = sides.filter((side) => side.kind === "failed");
      for (const side of failures) {
        this.message(`${side.name}: ${failureOf(side)}`);
      }
      status = Math.max(
        status,
        failures.length > 0 ? TROUBLE : this.compareSides(sides[0], sides[1], true),
      );
    }
    return status;
  }

  /** The entries of the directory `path` without the excluded names; none if it is missing. */
  private entries(path: string): ReadonlyMap<string, FsNode["kind"]> | undefined {
    const opened = openDirectory(this.invocation.world, this.invocation.session, path);
    if (!opened.ok) {
      if (opened.error === "ENOENT") {
        return new Map();
      }
      this.message(`${path}: ${LOOKUP_ERROR_MESSAGES[opened.error]}`);
      return undefined;
    }
    return new Map(
      opened.entries
        .filter(
          ({ name }) =>
            name !== "." &&
            name !== ".." &&
            !this.settings.excluded.some((matches) => matches(name)),
        )
        .map(({ name, kind }) => [name, kind]),
    );
  }

  private compareFiles(left: FileSide, right: FileSide, nested: boolean): number {
    const { stdout } = this.invocation;
    const binary = !this.has("text") && (left.text.includes("\0") || right.text.includes("\0"));
    const names = [
      this.settings.labels[0] ?? left.name,
      this.settings.labels[1] ?? right.name,
    ] as const;
    if (binary && left.text !== right.text) {
      stdout(
        this.has("brief")
          ? `Files ${shown(names[0])} and ${shown(names[1])} differ\n`
          : `Binary files ${shown(names[0])} and ${shown(names[1])} differ\n`,
      );
      return DIFFERENT;
    }
    const old = this.readText(left.text);
    const now = this.readText(right.text);
    const hunks = left.text === right.text ? [] : this.hunks(old, now);
    if (hunks.every((hunk) => hunk.ignorable)) {
      if (this.has("report-identical-files")) {
        stdout(`Files ${shown(names[0])} and ${shown(names[1])} are identical\n`);
      }
      if (this.settings.style === "columns" && !this.has("brief")) {
        stdout(this.format(old, now, hunks));
      }
      return SAME;
    }
    if (this.has("brief")) {
      stdout(`Files ${shown(names[0])} and ${shown(names[1])} differ\n`);
      return DIFFERENT;
    }
    if (nested) {
      stdout(`diff${this.switches()} ${headerName(left.name)} ${headerName(right.name)}\n`);
    }
    stdout(this.header(left, right) + this.format(old, now, hunks));
    return DIFFERENT;
  }

  /** The two lines `---` and `+++` with names and times in front of `-u` and `-c`. */
  private header(left: FileSide, right: FileSide): string {
    const { style, labels } = this.settings;
    if (style !== "unified" && style !== "context") {
      return "";
    }
    const line = (mark: string, side: FileSide, label: string | undefined): string =>
      `${mark} ${label ?? `${headerName(side.name)}\t${timestamp(side.mtime)}`}\n`;
    const [first, second] = style === "unified" ? ["---", "+++"] : ["***", "---"];
    return line(first, left, labels[0]) + line(second, right, labels[1]);
  }

  private format(old: DiffText, now: DiffText, hunks: readonly Hunk[]): string {
    const { style, context, width } = this.settings;
    switch (style) {
      case "normal":
        return normalFormat(old, now, hunks);
      case "unified":
        return unifiedFormat(old, now, hunks, context);
      case "context":
        return contextFormat(old, now, hunks, context);
      case "columns":
        return columnFormat(old, now, hunks, {
          width,
          suppressCommon: this.has("suppress-common-lines"),
          leftColumn: this.has("left-column"),
        });
    }
  }

  private readText(content: string): DiffText {
    const text = this.has("strip-trailing-cr") ? content.replaceAll("\r\n", "\n") : content;
    const lines = text.split("\n");
    const last = lines.pop() ?? "";
    if (last === "") {
      return { lines, incomplete: false };
    }
    return { lines: [...lines, last], incomplete: true };
  }

  /** The changes between two texts, by what counts of their lines. */
  private hunks(old: DiffText, now: DiffText): Hunk[] {
    const { whiteSpace, expandTabs } = this.settings;
    const ignoreCase = this.has("ignore-case");
    const keys = (text: DiffText): string[] =>
      text.lines.map((line, index) => {
        const key = lineKey(line, whiteSpace, expandTabs, ignoreCase);
        // A last line without a newline differs from a complete one, unless trailing white
        // space is ignored; a newline cannot occur in a line, so it marks the difference.
        const incomplete = text.incomplete && index === text.lines.length - 1;
        return incomplete && whiteSpace === "none" ? `${key}\n` : key;
      });
    const raw = (text: DiffText): readonly string[] =>
      text.incomplete ? [...text.lines.slice(0, -1), `${text.lines.at(-1) ?? ""}\n`] : text.lines;
    const ends = identicalEnds(raw(old), raw(now), Math.max(0, this.settings.context));
    const middle = (lines: readonly string[]): readonly string[] =>
      lines.slice(ends.start, lines.length - ends.end);
    const compared = compareLines(middle(keys(old)), middle(keys(now)));
    if (compared === "too-large") {
      throw new DiffStop({ stop: { key: "large-output-not-simulated" } });
    }
    const changes = compared.map((change) => ({
      ...change,
      line0: change.line0 + ends.start,
      line1: change.line1 + ends.start,
    }));
    const blank = (line: string | undefined): boolean =>
      whiteSpace === "none" ? line === "" : line?.trim() === "";
    const ignorable = (change: Change): boolean =>
      this.has("ignore-blank-lines") &&
      old.lines.slice(change.line0, change.line0 + change.deleted).every(blank) &&
      now.lines.slice(change.line1, change.line1 + change.inserted).every(blank);
    return changes.map((change) => ({ ...change, ignorable: ignorable(change) }));
  }

  /** The options as the player wrote them, for the lines `diff -r a/x b/x`. */
  private switches(): string {
    const { args } = this.invocation;
    const operandsUpTo = (count: number): number => {
      const parsed = parseOptions(args.slice(0, count), OPTIONS);
      return parsed.ok ? parsed.operands.length : -1;
    };
    return args
      .filter((arg, index) => {
        const before = operandsUpTo(index);
        return arg !== "--" && (before < 0 || operandsUpTo(index + 1) <= before);
      })
      .map((arg) => ` ${shellQuote(arg)}`)
      .join("");
  }
}

type FileSide = Extract<Side, { kind: "file" }>;

/** A missing file is an empty one from the start of the epoch. */
function asFile(side: Side): FileSide {
  return side.kind === "file" ? side : { kind: "file", name: side.name, text: "", mtime: 0 };
}

function failureOf(side: Side): string {
  return side.kind === "failed" ? side.message : LOOKUP_ERROR_MESSAGES.ENOENT;
}

/** `file_type` of gnulib. */
function typeOf(side: Side): string {
  if (side.kind === "directory") {
    return "directory";
  }
  return side.kind === "file" && side.text === "" ? "regular empty file" : "regular file";
}

/** The file in `directory` with the name of `file`. */
function inDirectory(directory: string, file: string): string {
  return fileNameConcat(directory, stripTrailingSlashes(lastComponent(file)));
}

/** A name in a message, quoted for a shell where it needs that. */
function shown(name: string): string {
  return shellQuote(name);
}

/** util.c's `c_escape`: a name with spaces or special characters goes into double quotes. */
function headerName(name: string): string {
  if (!/[\s"\\\p{Cc}]/u.test(name)) {
    return name;
  }
  return `"${name.replace(/["\\]/gu, "\\$&").replaceAll("\n", "\\n").replaceAll("\t", "\\t")}"`;
}

/** What counts of `line` for the comparison. */
function lineKey(
  line: string,
  whiteSpace: WhiteSpace,
  expandTabs: boolean,
  ignoreCase: boolean,
): string {
  let key = line;
  if (expandTabs && whiteSpace !== "all" && whiteSpace !== "change") {
    let column = 0;
    key = "";
    for (const character of line) {
      const text = character === "\t" ? " ".repeat(8 - (column % 8)) : character;
      key += text;
      column += character === "\t" ? text.length : 1;
    }
  }
  switch (whiteSpace) {
    case "all":
      key = key.replace(/\s+/gu, "");
      break;
    case "change":
      key = key.replace(/\s+/gu, " ").replace(/ $/u, "");
      break;
    case "trailing":
      key = key.trimEnd();
      break;
    case "none":
      break;
  }
  return ignoreCase ? key.toLowerCase() : key;
}

/** The time in a header: `2026-12-22 08:00:00.000000000 +0000`. */
function timestamp(time: number): string {
  const { year, month, day, hour, minute, second } = utcCalendarTime(time);
  const two = (value: number): string => String(value).padStart(2, "0");
  const milliseconds = String(((time % 1000) + 1000) % 1000).padStart(3, "0");
  return (
    `${String(year)}-${two(month)}-${two(day)} ` +
    `${two(hour)}:${two(minute)}:${two(second)}.${milliseconds}000000 +0000`
  );
}
