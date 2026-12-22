// The output formats of `diff` (diffutils 3.10): the normal format of `src/normal.c`, the
// unified and context formats of `src/context.c`, and two columns like `src/side.c`. Every
// function returns the text for the changes of one pair of files.

import type { Change } from "./diff-lines";
import { displayWidth } from "../display-width";

/** The lines of a file as `diff` prints them, without line ends. */
export interface DiffText {
  readonly lines: readonly string[];
  /** Whether the last line has no newline. */
  readonly incomplete: boolean;
}

/** A change and whether its lines count (`-B` ignores changes that only have blank lines). */
export interface Hunk extends Change {
  readonly ignorable: boolean;
}

const NO_NEWLINE = "\\ No newline at end of file\n";

/** The lines `from` to before `to` with `prefix`, and the note for a last line without newline. */
function prefixed(text: DiffText, from: number, to: number, prefix: string): string {
  let result = "";
  for (let index = from; index < to; index++) {
    result += `${prefix}${text.lines[index] ?? ""}\n`;
    if (text.incomplete && index === text.lines.length - 1) {
      result += NO_NEWLINE;
    }
  }
  return result;
}

/** util.c's `print_number_range`: `5` or `5,7`; an empty range is the line before it. */
function range(from: number, count: number): string {
  return count > 1 ? `${String(from + 1)},${String(from + count)}` : String(from + count);
}

/** The normal format: `2c2`, the old lines with `<`, `---`, the new ones with `>`. */
export function normalFormat(old: DiffText, now: DiffText, hunks: readonly Hunk[]): string {
  let result = "";
  for (const { line0, line1, deleted, inserted, ignorable } of hunks) {
    if (ignorable) {
      continue;
    }
    const kind = deleted === 0 ? "a" : inserted === 0 ? "d" : "c";
    result += `${range(line0, deleted)}${kind}${range(line1, inserted)}\n`;
    result += prefixed(old, line0, line0 + deleted, "< ");
    if (kind === "c") {
      result += "---\n";
    }
    result += prefixed(now, line1, line1 + inserted, "> ");
  }
  return result;
}

/** Changes that stand so close together that their context lines meet. */
interface ContextGroup {
  readonly hunks: readonly Hunk[];
  readonly from0: number;
  readonly to0: number;
  readonly from1: number;
  readonly to1: number;
}

/** context.c's `find_hunk`: groups the changes with `context` lines around them. */
function contextGroups(
  old: DiffText,
  now: DiffText,
  hunks: readonly Hunk[],
  context: number,
): ContextGroup[] {
  const groups: Hunk[][] = [];
  let previous: Hunk | undefined;
  for (const hunk of hunks) {
    const gap = previous === undefined ? 0 : hunk.line0 - (previous.line0 + previous.deleted);
    // An ignorable change joins a group only if it stands within its context.
    const limit = hunk.ignorable || previous?.ignorable === true ? context : 2 * context + 1;
    const group = groups.at(-1);
    if (group === undefined || gap >= limit) {
      groups.push([hunk]);
    } else {
      group.push(hunk);
    }
    previous = hunk;
  }
  return groups.flatMap((group) => {
    const [first] = group;
    const last = group.at(-1);
    if (first === undefined || last === undefined || group.every((hunk) => hunk.ignorable)) {
      return [];
    }
    return [
      {
        hunks: group,
        from0: Math.max(0, first.line0 - context),
        to0: Math.min(old.lines.length, last.line0 + last.deleted + context),
        from1: Math.max(0, first.line1 - context),
        to1: Math.min(now.lines.length, last.line1 + last.inserted + context),
      },
    ];
  });
}

/** The unified format without its two header lines. */
export function unifiedFormat(
  old: DiffText,
  now: DiffText,
  hunks: readonly Hunk[],
  context: number,
): string {
  const unifiedRange = (from: number, to: number): string => {
    const count = to - from;
    return count === 1
      ? String(from + 1)
      : `${String(count === 0 ? from : from + 1)},${String(count)}`;
  };
  let result = "";
  for (const group of contextGroups(old, now, hunks, context)) {
    result += `@@ -${unifiedRange(group.from0, group.to0)} +${unifiedRange(group.from1, group.to1)} @@\n`;
    let at = group.from0;
    for (const { line0, line1, deleted, inserted } of group.hunks) {
      result += prefixed(old, at, line0, " ");
      result += prefixed(old, line0, line0 + deleted, "-");
      result += prefixed(now, line1, line1 + inserted, "+");
      at = line0 + deleted;
    }
    result += prefixed(old, at, group.to0, " ");
  }
  return result;
}

/** The context format without its two header lines. */
export function contextFormat(
  old: DiffText,
  now: DiffText,
  hunks: readonly Hunk[],
  context: number,
): string {
  let result = "";
  for (const group of contextGroups(old, now, hunks, context)) {
    const count0 = group.to0 - group.from0;
    const count1 = group.to1 - group.from1;
    result += `***************\n*** ${range(group.from0, count0)} ****\n`;
    if (group.hunks.some((hunk) => hunk.deleted > 0)) {
      let at = group.from0;
      for (const { line0, deleted, inserted } of group.hunks) {
        result += prefixed(old, at, line0, "  ");
        result += prefixed(old, line0, line0 + deleted, inserted > 0 ? "! " : "- ");
        at = line0 + deleted;
      }
      result += prefixed(old, at, group.to0, "  ");
    }
    result += `--- ${range(group.from1, count1)} ----\n`;
    if (group.hunks.some((hunk) => hunk.inserted > 0)) {
      let at = group.from1;
      for (const { line1, deleted, inserted } of group.hunks) {
        result += prefixed(now, at, line1, "  ");
        result += prefixed(now, line1, line1 + inserted, deleted > 0 ? "! " : "+ ");
        at = line1 + inserted;
      }
      result += prefixed(now, at, group.to1, "  ");
    }
  }
  return result;
}

/** The options of the two columns. */
export interface ColumnOptions {
  readonly width: number;
  readonly suppressCommon: boolean;
  readonly leftColumn: boolean;
}

const TAB = 8;
/** The least width of the gutter between the columns. */
const GUTTER = 3;

/** Two columns (`-y`), following `src/side.c`. */
export function columnFormat(
  old: DiffText,
  now: DiffText,
  hunks: readonly Hunk[],
  options: ColumnOptions,
): string {
  // diff.c's calculation of the half width and of the second column.
  const { width } = options;
  const minimum = TAB + GUTTER;
  const unaligned = (width >> 1) + (minimum >> 1) + (width & minimum & 1);
  const aligned = unaligned - (unaligned % TAB);
  const half = Math.max(0, Math.min(aligned - GUTTER, width - aligned));
  const second = half === 0 ? width : aligned;

  const row = (left: number | undefined, separator: string, right: number | undefined): string => {
    let text = "";
    let column = 0;
    let newline = false;
    if (left !== undefined) {
      newline = !(old.incomplete && left === old.lines.length - 1);
      const shown = halfLine(old.lines[left] ?? "", 0, half);
      text += shown.text;
      column = shown.column;
    }
    const rightNewline = right !== undefined && !(now.incomplete && right === now.lines.length - 1);
    if (separator !== " ") {
      const gutter = (half + second - 1) >> 1;
      text += tabsTo(column, gutter);
      column = Math.max(column, gutter) + 1;
      text += separator === "|" && newline !== rightNewline ? (newline ? "/" : "\\") : separator;
    }
    if (right !== undefined) {
      newline ||= rightNewline;
      const line = now.lines[right] ?? "";
      if (line !== "") {
        text += tabsTo(column, second);
        text += halfLine(line, second, half).text;
      }
    }
    return text + (newline ? "\n" : "");
  };

  let result = "";
  let next0 = 0;
  let next1 = 0;
  const common = (to0: number, to1: number): void => {
    if (!options.suppressCommon) {
      while (next0 < to0 || next1 < to1) {
        const left = next0 < to0 ? next0 : undefined;
        const right = next1 < to1 ? next1 : undefined;
        result += options.leftColumn ? row(left, "(", undefined) : row(left, " ", right);
        next0++;
        next1++;
      }
    }
    next0 = to0;
    next1 = to1;
  };
  for (const hunk of hunks) {
    if (hunk.ignorable) {
      continue;
    }
    common(hunk.line0, hunk.line1);
    const both = Math.min(hunk.deleted, hunk.inserted);
    for (let index = 0; index < both; index++) {
      result += row(hunk.line0 + index, "|", hunk.line1 + index);
    }
    for (let index = both; index < hunk.inserted; index++) {
      result += row(undefined, ">", hunk.line1 + index);
    }
    for (let index = both; index < hunk.deleted; index++) {
      result += row(hunk.line0 + index, "<", undefined);
    }
    next0 = hunk.line0 + hunk.deleted;
    next1 = hunk.line1 + hunk.inserted;
  }
  common(old.lines.length, now.lines.length);
  return result;
}

/** side.c's `tab_from_to`: tabs and spaces from the column `from` to the column `to`. */
function tabsTo(from: number, to: number): string {
  let text = "";
  let column = from;
  for (let tab = column + TAB - (column % TAB); tab <= to; tab += TAB) {
    text += "\t";
    column = tab;
  }
  return text + " ".repeat(Math.max(0, to - column));
}

/** side.c's `print_half_line`: as much of `line` as fits into `bound` columns from `indent` on. */
function halfLine(
  line: string,
  indent: number,
  bound: number,
): { readonly text: string; readonly column: number } {
  let text = "";
  let input = 0;
  let output = 0;
  for (const character of line) {
    if (character === "\t") {
      const spaces = TAB - (input % TAB);
      if (input === output) {
        const stop = output + spaces;
        if (stop < bound) {
          output = stop;
          text += "\t";
        }
      }
      input += spaces;
      continue;
    }
    const width = Math.max(0, displayWidth(character));
    input += width;
    if (input <= bound) {
      output = input;
      text += character;
    }
  }
  return { text, column: indent + output };
}
