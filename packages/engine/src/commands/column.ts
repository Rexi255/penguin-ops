// The command `column` of util-linux 2.41, following `text-utils/column.c`: sets the lines of its
// inputs in as many columns as fit on the terminal, from top to bottom or with `-x` from left to
// right. `-t` makes a table instead: it splits the lines at blanks or the characters of `-s` and
// pads the cells, with two spaces or the text of `-o` between the columns. `-N` names the
// columns, `-R` aligns columns to the right, `-H` hides and `-O` orders them, `-l` limits their
// number, and `-L` keeps empty lines. JSON, trees, colours and cells that are cut or wrapped to
// the terminal's width are not simulated.

import { type CommandInvocation, defineCommand, type OptionFailure } from "../command-registry";
import { displayWidth } from "../display-width";
import type { CommandResult } from "../interpreter";
import type { ParsedOption } from "../options";
import { xnumtoumax } from "../xstrtol";
import { STDIN_OPERAND, TERMINAL_INPUT } from "./head-tail";
import {
  complain,
  fail,
  FAILURE,
  hasOption,
  InputReader,
  IS_A_DIRECTORY,
  lastArgument,
  splitRecords,
} from "./text-input";

type ColumnOption =
  | "table"
  | "separator"
  | "output-separator"
  | "columns"
  | "right"
  | "hide"
  | "order"
  | "limit"
  | "no-headings"
  | "keep-empty-lines"
  | "output-width"
  | "fillrows"
  | "other"
  | "help"
  | "version";

const TAB_WIDTH = 8;
const DEFAULT_TERMINAL_WIDTH = 80;

export const column = defineCommand<ColumnOption>({
  name: "column",
  options: [
    { id: "other", long: "color", argument: "optional" },
    { id: "output-width", short: "c", long: "output-width", argument: "required" },
    { id: "output-width", long: "columns", argument: "required" },
    { id: "fillrows", short: "x", long: "fillrows", argument: "none" },
    { id: "separator", short: "s", long: "separator", argument: "required" },
    { id: "separator", long: "input-separator", argument: "required" },
    { id: "other", short: "J", long: "json", argument: "none" },
    { id: "keep-empty-lines", short: "L", long: "keep-empty-lines", argument: "none" },
    { id: "keep-empty-lines", long: "table-empty-lines", argument: "none" },
    { id: "output-separator", short: "o", long: "output-separator", argument: "required" },
    { id: "table", short: "t", long: "table", argument: "none" },
    { id: "other", short: "C", long: "table-column", argument: "required" },
    { id: "columns", short: "N", long: "table-columns", argument: "required" },
    { id: "limit", short: "l", long: "table-columns-limit", argument: "required" },
    { id: "hide", short: "H", long: "table-hide", argument: "required" },
    { id: "other", short: "n", long: "table-name", argument: "required" },
    { id: "other", short: "m", long: "table-maxout", argument: "none" },
    { id: "other", short: "E", long: "table-noextreme", argument: "required" },
    { id: "no-headings", short: "d", long: "table-noheadings", argument: "none" },
    { id: "order", short: "O", long: "table-order", argument: "required" },
    { id: "right", short: "R", long: "table-right", argument: "required" },
    { id: "other", short: "T", long: "table-truncate", argument: "required" },
    { id: "other", short: "W", long: "table-wrap", argument: "required" },
    { id: "other", long: "wrap-separator", argument: "required" },
    { id: "other", short: "e", long: "table-header-repeat", argument: "none" },
    { id: "other", short: "K", long: "table-header-as-columns", argument: "none" },
    { id: "other", long: "table-colorscheme", argument: "required" },
    { id: "other", short: "r", long: "tree", argument: "required" },
    { id: "other", short: "i", long: "tree-id", argument: "required" },
    { id: "other", short: "p", long: "tree-parent", argument: "required" },
    { id: "other", short: "S", long: "use-spaces", argument: "required" },
    { id: "help", short: "h", long: "help", argument: "none" },
    { id: "version", short: "V", long: "version", argument: "none" },
  ],
  simulated: [
    "table",
    "separator",
    "output-separator",
    "columns",
    "right",
    "hide",
    "order",
    "limit",
    "no-headings",
    "keep-empty-lines",
    "output-width",
    "fillrows",
  ],
  usageErrorStatus: FAILURE,
  checkOption: checkColumnOption,
  run: runColumn,
});

function checkColumnOption(option: ParsedOption<ColumnOption>): OptionFailure | undefined {
  const argument = option.argument ?? "";
  if (option.id === "output-width" && readNumber(argument) === undefined) {
    return { message: `invalid columns argument: '${argument}'`, tryHelp: false };
  }
  if (option.id !== "limit") {
    return undefined;
  }
  const limit = readNumber(argument);
  if (limit === undefined) {
    return { message: `invalid columns limit argument: '${argument}'`, tryHelp: false };
  }
  return limit === 0
    ? { message: "columns limit must be greater than zero", tryHelp: false }
    : undefined;
}

function readNumber(text: string): number | undefined {
  const value = xnumtoumax(text, "");
  return value === undefined ? undefined : Number(value);
}

function runColumn(invocation: CommandInvocation<ColumnOption>): CommandResult {
  const table = hasOption(invocation, "table");
  const needsTable = ["columns", "right", "hide", "order", "limit"] as const;
  if (!table && needsTable.some((id) => hasOption(invocation, id))) {
    return fail(invocation, "option --table required for all --table-*");
  }
  const read = readLines(invocation);
  if ("stop" in read) {
    return read;
  }
  if (read.unreadable) {
    return { exitStatus: FAILURE };
  }
  const status = { exitStatus: read.failed ? FAILURE : 0 };
  if (read.lines.length === 0) {
    return status;
  }
  if (table) {
    const text = formatTable(read.lines, invocation);
    if (typeof text !== "string") {
      return fail(invocation, `undefined column name '${text.unknownColumn}'`);
    }
    invocation.stdout(text);
    // column.c forgets about files it could not open when it writes a table.
    return { exitStatus: 0 };
  }
  const width =
    readNumber(lastArgument(invocation.options, "output-width") ?? "") ??
    invocation.terminal?.columns ??
    DEFAULT_TERMINAL_WIDTH;
  invocation.stdout(fillColumns(read.lines, width, hasOption(invocation, "fillrows")));
  return status;
}

interface ReadLines {
  readonly lines: readonly string[];
  /** Whether a file could not be opened. */
  readonly failed: boolean;
  /** Whether a directory stopped the reading, after which column writes nothing. */
  readonly unreadable: boolean;
}

/** All lines of the inputs; empty ones only with `-L`. */
function readLines(invocation: CommandInvocation<ColumnOption>): ReadLines | typeof TERMINAL_INPUT {
  const reader = new InputReader(invocation);
  const keepsEmpty = hasOption(invocation, "keep-empty-lines");
  const inputs =
    invocation.operands.length === 0
      ? [{ name: STDIN_OPERAND, input: reader.readStdin() }]
      : invocation.operands.map((name) => ({ name, input: reader.readFile(name) }));
  const lines: string[] = [];
  let failed = false;
  for (const { name, input } of inputs) {
    switch (input.kind) {
      case "terminal":
        return TERMINAL_INPUT;
      case "failed":
        complain(invocation, `${name}: ${input.message}`);
        failed = true;
        break;
      case "directory":
        complain(invocation, `read failed: ${IS_A_DIRECTORY}`);
        return { lines: [], failed: true, unreadable: true };
      case "text":
        for (const line of splitRecords(input.text, "\n").records) {
          if (line.trim() !== "") {
            lines.push(line);
          } else if (keepsEmpty) {
            lines.push("");
          }
        }
        break;
    }
  }
  return { lines, failed, unreadable: false };
}

/** The largest of `numbers`; `Math.max` cannot take the lines of a long file at once. */
function maximum(numbers: readonly number[]): number {
  return numbers.reduce((largest, number) => Math.max(largest, number), 0);
}

/** Sets `entries` in columns of a multiple of eight cells, padded with tabs. */
export function fillColumns(entries: readonly string[], width: number, byRows: boolean): string {
  const widest = maximum(entries.map(displayWidth));
  if (widest >= width) {
    return entries.map((entry) => `${entry}\n`).join("");
  }
  const cell = widest + TAB_WIDTH - (widest % TAB_WIDTH);
  const perRow = Math.max(1, Math.trunc(width / cell));
  const rowCount = Math.ceil(entries.length / perRow);
  const rows = Array.from({ length: rowCount }, (_, row) =>
    entries.filter((_entry, index) =>
      byRows ? Math.trunc(index / perRow) === row : index % rowCount === row,
    ),
  );
  return rows
    .map((row) => {
      const padded = row.map((entry, index) => {
        const missing = cell - displayWidth(entry);
        return index === row.length - 1
          ? entry
          : entry + "\t".repeat(Math.ceil(missing / TAB_WIDTH));
      });
      return `${padded.join("")}\n`;
    })
    .join("");
}

/** The table of `-t`, or the name of a column that does not exist. */
function formatTable(
  lines: readonly string[],
  invocation: CommandInvocation<ColumnOption>,
): string | { readonly unknownColumn: string } {
  const { options } = invocation;
  const limit = readNumber(lastArgument(options, "limit") ?? "");
  const separators = lastArgument(options, "separator");
  const rows = lines.map((line) => splitCells(line, separators, limit));
  const names =
    lastArgument(options, "columns")
      ?.split(",")
      .filter((name) => name !== "") ?? [];
  const count = maximum([names.length, ...rows.map((row) => row.length)]);

  /** The indexes of the columns that `-R`, `-H` or `-O` lists. */
  const listed = (id: ColumnOption): readonly number[] | { readonly unknownColumn: string } => {
    const indexes: number[] = [];
    for (const name of lastArgument(options, id)?.split(",") ?? []) {
      const byName = names.indexOf(name);
      const byNumber = /^\d+$/u.test(name) ? Number(name) - 1 : -1;
      // `-1` stands for the last column.
      const index = byName < 0 && name === "-1" ? count - 1 : byName >= 0 ? byName : byNumber;
      if (name === "0") {
        // `0` stands for all columns.
        indexes.push(...Array.from({ length: count }, (_, position) => position));
      } else if (index < 0 || index >= count) {
        return { unknownColumn: name };
      } else {
        indexes.push(index);
      }
    }
    return indexes;
  };
  const right = listed("right");
  const hidden = listed("hide");
  const ordered = listed("order");
  if ("unknownColumn" in right) {
    return right;
  }
  if ("unknownColumn" in hidden) {
    return hidden;
  }
  if ("unknownColumn" in ordered) {
    return ordered;
  }
  const all = Array.from({ length: count }, (_, index) => index);
  const shown = [...new Set([...ordered, ...all])].filter((index) => !hidden.includes(index));
  const withHeader = names.length > 0 && !hasOption(invocation, "no-headings");
  const allRows = withHeader ? [names, ...rows] : rows;
  const widths = shown.map((index) =>
    maximum(allRows.map((row) => displayWidth(row[index] ?? ""))),
  );
  const between = lastArgument(options, "output-separator") ?? "  ";
  return allRows
    .map((row) => {
      const cells = shown.map((index, position) => {
        const cell = row[index] ?? "";
        const last = position === shown.length - 1;
        if (last && cell === "") {
          return cell;
        }
        const padding = " ".repeat((widths[position] ?? 0) - displayWidth(cell));
        if (right.includes(index)) {
          return padding + cell;
        }
        // The last column is not padded.
        return last ? cell : cell + padding;
      });
      return `${cells.join(between)}\n`;
    })
    .join("");
}

/**
 * The cells of a line: at runs of blanks without `-s`, else at every single character of
 * `separators`. The last of `limit` cells keeps the rest of the line.
 */
function splitCells(
  line: string,
  separators: string | undefined,
  limit: number | undefined,
): readonly string[] {
  const isSeparator = (character: string | undefined) =>
    character !== undefined && (separators ?? "\t ").includes(character);
  const greedy = separators === undefined;
  const cells: string[] = [];
  let position = 0;
  const skip = () => {
    while (greedy && isSeparator(line[position])) {
      position++;
    }
  };
  skip();
  // Without `-s` blanks at the end are skipped, with it they are followed by an empty cell.
  while (greedy ? position < line.length : position <= line.length) {
    if (limit !== undefined && cells.length === limit - 1) {
      cells.push(line.slice(position));
      return cells;
    }
    let end = position;
    while (end < line.length && !isSeparator(line[end])) {
      end++;
    }
    cells.push(line.slice(position, end));
    position = end + 1;
    skip();
  }
  return cells;
}
