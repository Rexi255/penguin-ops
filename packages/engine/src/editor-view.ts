// The screen of the editor `nano` 8.4 (ADR 0195): the title bar, the text, the status bar and the
// shortcuts, laid out for the size of the terminal like nano's own screen (`winio.c`), whose code
// is not used here. nano draws the bars, the keys and what it highlights in reverse video.

import { displayWidth } from "./display-width";
import {
  type EditorMode,
  type EditorNotice,
  type EditorQuestion,
  editorRows,
  type EditorSize,
  type EditorState,
  type PromptMode,
  topLine,
} from "./editor";
import { cellsOf, characterAt, columnOf, lineAt, offsetAt, shownCharacter } from "./editor-text";

/** A piece of a row: plain, in reverse video, or the character under the cursor. */
export interface EditorSegment {
  readonly text: string;
  readonly style: "plain" | "reverse" | "cursor";
}

export type EditorRow = readonly EditorSegment[];

export interface EditorView {
  /** The title bar, as wide as the terminal; missing on a very low terminal. */
  readonly title: string | undefined;
  readonly rows: readonly EditorRow[];
  /** The status bar: a message or a question, or empty. */
  readonly status: EditorRow;
  /** What the game says in the status bar instead, in the player's language. */
  readonly notice: EditorNotice | undefined;
  /** The two lines of shortcuts; none on a low terminal. */
  readonly shortcuts: readonly EditorRow[];
}

/** What nano calls itself in the title bar. */
const BRANDING = "GNU nano 8.4";
const MODIFIED = "Modified";

export function editorView(state: EditorState, { rows, columns }: EditorSize): EditorView {
  const layout = editorRows(rows);
  const top = visibleTop(state, layout.text);
  const lines = Array.from({ length: layout.text }, (_, row) => textRow(state, top + row, columns));
  return {
    title: layout.title === 0 ? undefined : titleBar(state, columns),
    rows: lines,
    status: statusBar(state, columns),
    notice: state.notice,
    shortcuts: layout.shortcuts === 0 ? [] : shortcutRows(state.mode, columns),
  };
}

/** The first line on the screen, also after the terminal got smaller with the cursor below it. */
function visibleTop(state: EditorState, height: number): number {
  const top = topLine(state, height);
  return Math.min(Math.max(top, state.y - height + 1), state.y);
}

/** A text cut or filled up to `width` cells. */
function fit(text: string, width: number): string {
  const cut = text.slice(0, offsetAt(text, width));
  return cut + " ".repeat(Math.max(0, width - displayWidth(cut)));
}

/** nano's title bar: its name, the name of the file in the middle, and whether it was changed. */
function titleBar({ buffers, name, isModified }: EditorState, columns: number): string {
  const left =
    buffers === undefined ? BRANDING : `[${String(buffers.number)}/${String(buffers.total)}]`;
  const path = name === "" ? "New Buffer" : name;
  const state = isModified ? MODIFIED : "";
  const pathWidth = displayWidth(path) + (isModified ? 1 : 0);
  let leftWidth = displayWidth(left) + 3;
  let stateWidth = displayWidth(state) + 2;
  // The place that "Modified" will need.
  let reserved = isModified ? 0 : MODIFIED.length + 1;
  const isTooWide = (): boolean => leftWidth + pathWidth + reserved + stateWidth > columns;
  let title = "";
  if (isTooWide()) {
    leftWidth = 2;
    reserved = isTooWide() ? 0 : reserved;
    if (isTooWide()) {
      leftWidth = 0;
      stateWidth -= 2;
    }
  } else {
    title = `  ${left}`;
  }
  const free = columns - leftWidth - reserved - stateWidth - pathWidth;
  const start = leftWidth === 0 ? 0 : leftWidth + Math.floor(free / 2);
  title = fit(title, start);
  if (pathWidth + reserved + stateWidth <= columns) {
    title += path;
  } else if (5 + stateWidth <= columns) {
    const hidden = 3 + pathWidth - columns + stateWidth;
    title += `...${path.slice(offsetAt(path, hidden))}`;
  }
  return fit(title, Math.max(0, columns - stateWidth)) + fit(state, Math.min(stateWidth, columns));
}

/** Collects the pieces of a row and joins neighbours with the same style. */
class RowBuilder {
  private readonly segments: EditorSegment[] = [];

  add(text: string, style: EditorSegment["style"] = "plain"): void {
    const last = this.segments.at(-1);
    if (text === "") {
      return;
    }
    if (last?.style === style) {
      this.segments[this.segments.length - 1] = { text: last.text + text, style };
    } else {
      this.segments.push({ text, style });
    }
  }

  build(): EditorRow {
    return this.segments;
  }
}

/** The first column nano shows of a line whose cursor is in `column`, on `width` cells. */
function pageStart(column: number, width: number): number {
  if (column === 0 || column + 2 < width) {
    return 0;
  }
  return width > 8 ? column - 6 - ((column - 6) % (width - 8)) : Math.max(0, column - (width - 2));
}

/** A row of the text: the line `y` with its number, or an empty row after the end. */
function textRow(state: EditorState, y: number, columns: number): EditorRow {
  const { lines, lineNumbers, mode, found } = state;
  const row = new RowBuilder();
  if (y >= lines.length) {
    return row.build();
  }
  const digits = String(lines.length).length;
  const margin = lineNumbers && columns >= 9 ? digits + 1 : 0;
  if (margin > 0) {
    row.add(String(y + 1).padStart(digits), "reverse");
    row.add(" ");
  }
  const line = lineAt(lines, y);
  const cursor = y === state.y && mode.kind === "edit" ? state.x : undefined;
  const width = Math.max(1, columns - margin);
  const start = y === state.y ? pageStart(columnOf(line, state.x), width) : 0;
  const isFound = (x: number): boolean =>
    found?.y === y && x >= found.x && x < found.x + found.length;
  addCells(row, line, { start, width, cursor, isReverse: isFound });
  return row.build();
}

/** The part of a line that is on the screen. */
interface Window {
  /** The first column that shows. */
  readonly start: number;
  readonly width: number;
  /** The offset of the cursor in the line. */
  readonly cursor: number | undefined;
  readonly isReverse: (x: number) => boolean;
}

/**
 * Adds the cells of `line` in the window. `<` and `>` in the first and the last cell say that the
 * line goes on there.
 */
function addCells(
  row: RowBuilder,
  line: string,
  { start, width, cursor, isReverse }: Window,
): void {
  const end = start + width;
  let column = 0;
  let x = 0;
  let last = start;
  const show = (text: string, at: number, style: EditorSegment["style"]): void => {
    row.add(text, style);
    last = at + displayWidth(text);
  };
  while (x < line.length && column < end) {
    const character = characterAt(line, x);
    const next = column + cellsOf(character, column);
    const isFirst = start > 0 && column <= start && next > start;
    const goesOn = next > end || (next === end && x + character.length < line.length);
    if (isFirst) {
      show("<", start, "reverse");
      row.add(" ".repeat(next - start - 1));
      last = next;
    } else if (goesOn) {
      row.add(" ".repeat(Math.max(0, end - 1 - column)));
      show(">", end - 1, "reverse");
    } else if (column >= start) {
      const shown = shownCharacter(character, column);
      if (x === cursor) {
        // The cursor covers one cell, also of a tab.
        const width = character === "\t" ? 1 : shown.length;
        row.add(shown.slice(0, width), "cursor");
        row.add(shown.slice(width));
      } else {
        row.add(shown, isReverse(x) ? "reverse" : "plain");
      }
      last = next;
    }
    column = next;
    x += character.length;
  }
  if (cursor === line.length && last < end) {
    row.add(" ", "cursor");
  }
}

/** The status bar: a prompt or a question over its whole width, or a message in the middle. */
function statusBar({ mode, message, searched }: EditorState, columns: number): EditorRow {
  const row = new RowBuilder();
  switch (mode.kind) {
    case "prompt":
      promptBar(row, mode, searched, columns);
      break;
    case "question": {
      // A space and the cursor follow the question.
      const question = questionText(mode.question, columns);
      const text = question.slice(0, offsetAt(question, Math.max(0, columns - 2)));
      row.add(`${text} `, "reverse");
      row.add(" ", "cursor");
      row.add(" ".repeat(Math.max(0, columns - displayWidth(text) - 2)), "reverse");
      break;
    }
    case "edit":
      if (message !== undefined) {
        const text = message.text.slice(0, offsetAt(message.text, columns));
        const start = Math.floor((columns - displayWidth(text)) / 2);
        row.add(" ".repeat(start > 1 ? start - 2 : start));
        row.add(start > 1 ? `[ ${text} ]` : text, "reverse");
      }
  }
  return row.build();
}

function questionText(question: EditorQuestion, columns: number): string {
  switch (question.kind) {
    case "save-modified":
      return "Save modified buffer?";
    case "different-name":
      return "Save file under DIFFERENT NAME?";
    case "overwrite": {
      const { name } = question.save;
      const room = columns - 'File "" exists; OVERWRITE?'.length - 2;
      const isLong = displayWidth(name) > room;
      const shown = isLong
        ? `...${name.slice(offsetAt(name, displayWidth(name) - room + 3))}`
        : name;
      return `File "${shown}" exists; OVERWRITE?`;
    }
  }
}

function promptText({ prompt }: PromptMode, searched: string, columns: number): string {
  switch (prompt) {
    case "write":
      return "Write to File";
    case "go-to-line":
      return "Enter line number, column number";
    case "search":
    case "search-backwards": {
      const shown = searched.slice(0, offsetAt(searched, Math.floor(columns / 3)));
      const last = searched === "" ? "" : ` [${shown}${shown === searched ? "" : "..."}]`;
      return `Search${prompt === "search" ? "" : " [Backwards]"}${last}`;
    }
  }
}

/** The prompt with the answer, which scrolls sideways when it is too long. */
function promptBar(row: RowBuilder, mode: PromptMode, searched: string, columns: number): void {
  const label = `${promptText(mode, searched, columns)}:`;
  const base = displayWidth(label) + 1;
  const width = Math.max(1, columns - base);
  const { answer, x } = mode;
  const column = columnOf(answer, x);
  const start = column < width - 1 ? 0 : column - (column % Math.max(1, width - 1));
  row.add(`${label}${start === 0 ? " " : "<"}`, "reverse");
  const shown = answer.slice(offsetAt(answer, start), offsetAt(answer, start + width - 1));
  const at = x - offsetAt(answer, start);
  const under = at < shown.length ? characterAt(shown, at) : " ";
  row.add(shown.slice(0, at), "reverse");
  row.add(under, "cursor");
  row.add(shown.slice(at + under.length), "reverse");
  const used = base + displayWidth(shown) + (at < shown.length ? 0 : 1);
  row.add(" ".repeat(Math.max(0, columns - used)), "reverse");
}

type Shortcut = readonly [key: string, label: string];

const HELP: Shortcut = ["^G", "Help"];
const CANCEL: Shortcut = ["^C", "Cancel"];

/** The shortcuts of nano's menus in its order: the first ones show, two in each column. */
const EDIT_SHORTCUTS: readonly Shortcut[] = [
  HELP,
  ["^X", "Exit"],
  ["^O", "Write Out"],
  ["^R", "Read File"],
  ["^F", "Where Is"],
  ["^\\", "Replace"],
  ["^K", "Cut"],
  ["^U", "Paste"],
  ["^T", "Execute"],
  ["^J", "Justify"],
  ["^C", "Location"],
  ["^/", "Go To Line"],
  ["M-U", "Undo"],
  ["M-E", "Redo"],
  ["M-A", "Set Mark"],
  ["M-6", "Copy"],
  ["M-]", "To Bracket"],
  ["^B", "Where Was"],
  ["M-B", "Previous"],
  ["M-F", "Next"],
  ["◂", "Back"],
  ["▸", "Forward"],
  ["^◂", "Prev Word"],
  ["^▸", "Next Word"],
  ["^A", "Home"],
  ["^E", "End"],
  ["^P", "Prev Line"],
  ["^N", "Next Line"],
];

const SEARCH_SHORTCUTS: readonly Shortcut[] = [
  HELP,
  CANCEL,
  ["M-C", "Case Sens"],
  ["M-R", "Reg.exp."],
  ["M-B", "Backwards"],
  ["^R", "Replace"],
  ["^P", "Older"],
  ["^N", "Newer"],
  ["^T", "Go To Line"],
];

const PROMPT_SHORTCUTS: Readonly<Record<PromptMode["prompt"], readonly Shortcut[]>> = {
  write: [
    HELP,
    CANCEL,
    ["M-D", "DOS Format"],
    ["M-M", "Mac Format"],
    ["M-A", "Append"],
    ["M-P", "Prepend"],
    ["M-B", "Backup File"],
    ["^T", "Browse"],
  ],
  search: SEARCH_SHORTCUTS,
  "search-backwards": SEARCH_SHORTCUTS,
  "go-to-line": [
    HELP,
    CANCEL,
    ["^W", "Begin of Paragr."],
    ["^O", "End of Paragraph"],
    ["^Y", "First Line"],
    ["^V", "Last Line"],
    ["^T", "Go To Text"],
  ],
};

/** The width of each answer to a question. */
const ANSWER_WIDTH = 16;

/** The two lines of shortcuts below the status bar. */
function shortcutRows(mode: EditorMode, columns: number): readonly EditorRow[] {
  const rows = [new RowBuilder(), new RowBuilder()] as const;
  if (mode.kind === "question") {
    addShortcut(rows[0], [" Y", "Yes"], ANSWER_WIDTH);
    addShortcut(rows[1], [" N", "No"], ANSWER_WIDTH);
    addShortcut(rows[1], CANCEL, ANSWER_WIDTH);
    return rows.map((row) => row.build());
  }
  const all = mode.kind === "edit" ? EDIT_SHORTCUTS : PROMPT_SHORTCUTS[mode.prompt];
  const shown = all.slice(0, Math.floor((columns + 40) / 20) * 2);
  const pairs = Math.ceil(shown.length / 2);
  const width = Math.floor(columns / pairs);
  if (width > 0) {
    shown.forEach((shortcut, index) => {
      const isDouble = shown.length % 2 === 1 && index + 2 === shown.length;
      const slack = index + 2 >= shown.length ? columns % width : 0;
      const row = index % 2 === 0 ? rows[0] : rows[1];
      addShortcut(row, shortcut, width * (isDouble ? 2 : 1) + slack);
    });
  }
  return rows.map((row) => row.build());
}

function addShortcut(row: RowBuilder, [key, label]: Shortcut, width: number): void {
  const shownKey = key.slice(0, width);
  row.add(shownKey, "reverse");
  const rest = width - displayWidth(shownKey);
  row.add(rest < 2 ? " ".repeat(rest) : ` ${fit(label, rest - 1)}`);
}
