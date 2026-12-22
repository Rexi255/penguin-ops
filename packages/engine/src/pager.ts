// The pager of `less` 668 (ADR 0149), the game's first full-screen program (ADR 0007): it shows
// its files a screen at a time on the whole terminal and reads keys until the player quits. The
// model is pure: the UI keeps a `PagerState`, gives every key to `pagerKey` and draws `pagerView`
// for the terminal's size.
//
// It follows less's defaults: long lines wrap, lines after the end of the file show a tilde, the
// short prompt names the file on its first screen, shows `(END)` at the end and `:` otherwise.
// Searches use extended regular expressions and are case-sensitive; the lines they find are
// highlighted. Every message of the pager is English, like the real program's. A search too
// complex for the game's matcher (ADR 0171) shows a game notice on the prompt line instead, which
// the UI writes in the player's language.

import { displayWidth } from "./display-width";
import { translatePattern } from "./grep-pattern";
import { compileRegex, type MatchBudget, matchBudget, type Matcher } from "./regex";

/** A file the pager shows; standard input has no name. */
export interface PagerFile {
  readonly name: string | undefined;
  readonly text: string;
}

/** The size of the terminal in cells: its rows include the prompt line. */
export interface PagerSize {
  readonly rows: number;
  readonly columns: number;
}

/** A search: its pattern as typed, its compiled pattern and its direction. */
interface Search {
  readonly pattern: string;
  readonly matcher: Matcher;
  readonly backward: boolean;
}

/**
 * A game notice on the prompt line, which the UI writes in the player's language: the search's
 * pattern is too complex for the game's matcher (ADR 0171).
 */
export type PagerNotice = "complex-pattern";

/** What the prompt line is doing: the prompt, typing a search or a colon command, or a message. */
export type PagerMode =
  | { readonly kind: "prompt" }
  | { readonly kind: "search"; readonly backward: boolean; readonly input: string }
  | { readonly kind: "colon" }
  | { readonly kind: "message"; readonly text: string }
  /** A game notice, which waits for any key. */
  | { readonly kind: "notice"; readonly notice: PagerNotice };

export interface PagerState {
  readonly files: readonly PagerFile[];
  /** The index of the file shown. */
  readonly fileIndex: number;
  /** The first row on the screen, counted in the rows of the wrapped file. */
  readonly top: number;
  /** Whether no key moved in this file yet: the prompt then names the file. */
  readonly firstScreen: boolean;
  readonly mode: PagerMode;
  /** The last search, which `n` and `N` repeat and whose matches are highlighted. */
  readonly search: Search | undefined;
}

/** A piece of a row, and whether it is part of a match of the search. */
export interface PagerSegment {
  readonly text: string;
  readonly match: boolean;
}

/** A row of the screen: a row of the file, or a tilde after its end. */
export type PagerRow =
  | { readonly kind: "text"; readonly segments: readonly PagerSegment[] }
  | { readonly kind: "tilde" };

/** What the terminal shows: the rows above the prompt line, and the prompt line. */
export interface PagerView {
  readonly rows: readonly PagerRow[];
  readonly prompt: string;
  /** Whether the prompt line takes typed text (a search), so the UI shows a cursor after it. */
  readonly typing: boolean;
  /** The game notice the prompt line shows in place of `prompt`, if any. */
  readonly notice: PagerNotice | undefined;
}

/** The mode of the notice for a search too complex for the game's matcher. */
const COMPLEX_PATTERN: PagerMode = { kind: "notice", notice: "complex-pattern" };

/** A tab stop every 8 columns, less's default (`-x8`). */
const TAB_WIDTH = 8;

/** Opens the pager on `files`, which must not be empty, at the top of the first one. */
export function openPager(files: readonly PagerFile[]): PagerState {
  if (files.length === 0) {
    throw new Error("the pager needs at least one file");
  }
  return {
    files,
    fileIndex: 0,
    top: 0,
    firstScreen: true,
    mode: { kind: "prompt" },
    search: undefined,
  };
}

/** One row of a wrapped file: the logical line it belongs to and its text. */
interface WrappedRow {
  readonly line: number;
  readonly text: string;
}

/**
 * The lines of `text`: split at newlines, without the empty line after a final newline. Tabs
 * expand to the next tab stop, and control characters show as `^X` like less's caret notation.
 */
export function fileLines(text: string): readonly string[] {
  const lines = text.split("\n");
  if (lines.at(-1) === "") {
    lines.pop();
  }
  return lines.map(expandLine);
}

function expandLine(line: string): string {
  let shown = "";
  let width = 0;
  for (const character of line) {
    const code = character.codePointAt(0) ?? 0;
    if (character === "\t") {
      const spaces = TAB_WIDTH - (width % TAB_WIDTH);
      shown += " ".repeat(spaces);
      width += spaces;
    } else if (code < 0x20 || code === 0x7f) {
      const caret = `^${String.fromCodePoint(code ^ 0x40)}`;
      shown += caret;
      width += 2;
    } else {
      shown += character;
      width += displayWidth(character);
    }
  }
  return shown;
}

/** The rows of `lines` on a screen `columns` wide: every line takes at least one row. */
function wrapLines(lines: readonly string[], columns: number): readonly WrappedRow[] {
  const rows: WrappedRow[] = [];
  lines.forEach((text, line) => {
    let row = "";
    let width = 0;
    for (const character of text) {
      const characterWidth = displayWidth(character);
      if (width + characterWidth > columns && row !== "") {
        rows.push({ line, text: row });
        row = "";
        width = 0;
      }
      row += character;
      width += characterWidth;
    }
    rows.push({ line, text: row });
  });
  return rows;
}

/** The lines and rows of the file shown, for a screen `size`. */
function layout(state: PagerState, size: PagerSize) {
  const file = state.files[state.fileIndex];
  const lines = fileLines(file?.text ?? "");
  const rows = wrapLines(lines, Math.max(1, size.columns));
  const page = Math.max(1, size.rows - 1);
  const lastTop = Math.max(0, rows.length - page);
  return { lines, rows, page, lastTop };
}

/**
 * The top row moved by `by` rows: never above the top of the file, and forward never past the
 * last screen, except that a search may have put its line at the top below it.
 */
function scrolled(state: PagerState, size: PagerSize, by: number): PagerState {
  const { lastTop } = layout(state, size);
  const current = Math.min(state.top, shownTop(state, size));
  const top = Math.max(0, Math.min(current + by, Math.max(lastTop, by > 0 ? current : lastTop)));
  return { ...state, top, firstScreen: false, mode: { kind: "prompt" } };
}

/**
 * The pager after the key `key` (a `KeyboardEvent.key`), or "quit". Unknown keys change
 * nothing, like less's bell.
 */
export function pagerKey(state: PagerState, key: string, size: PagerSize): PagerState | "quit" {
  switch (state.mode.kind) {
    case "search":
      return searchKey(state, state.mode, key, size);
    case "colon":
      return colonKey(state, key);
    case "message": {
      // "(press RETURN)": like less's get_return(), Enter and Space only close the message; any
      // other key closes it and then does what it does at the prompt, so `q` quits.
      const closed: PagerState = { ...state, mode: { kind: "prompt" } };
      return key === "Enter" || key === " " ? closed : promptKey(closed, key, size);
    }
    case "notice":
      // A game notice waits for any key, which then does nothing else.
      return { ...state, mode: { kind: "prompt" } };
    case "prompt":
      return promptKey(state, key, size);
  }
}

function promptKey(state: PagerState, key: string, size: PagerSize): PagerState | "quit" {
  const { page, lastTop } = layout(state, size);
  const half = Math.max(1, Math.floor(page / 2));
  switch (key) {
    case "q":
    case "Q":
      return "quit";
    case " ":
    case "f":
    case "z":
    case "PageDown":
      return scrolled(state, size, page);
    case "b":
    case "w":
    case "PageUp":
      return scrolled(state, size, -page);
    case "Enter":
    case "j":
    case "e":
    case "ArrowDown":
      return scrolled(state, size, 1);
    case "k":
    case "y":
    case "ArrowUp":
      return scrolled(state, size, -1);
    case "d":
      return scrolled(state, size, half);
    case "u":
      return scrolled(state, size, -half);
    case "g":
    case "<":
    case "Home":
      return scrolled({ ...state, top: 0 }, size, 0);
    case "G":
    case ">":
    case "End":
      return scrolled({ ...state, top: lastTop }, size, 0);
    case "/":
      return { ...state, mode: { kind: "search", backward: false, input: "" } };
    case "?":
      return { ...state, mode: { kind: "search", backward: true, input: "" } };
    case "n":
      return repeatSearch(state, size, false);
    case "N":
      return repeatSearch(state, size, true);
    case ":":
      return { ...state, mode: { kind: "colon" } };
    default:
      return state;
  }
}

/** Typing a search after `/` or `?`: Enter runs it, Backspace on an empty line cancels it. */
function searchKey(
  state: PagerState,
  mode: Extract<PagerMode, { kind: "search" }>,
  key: string,
  size: PagerSize,
): PagerState {
  switch (key) {
    case "Enter":
      return runSearch(state, mode.input, mode.backward, size);
    case "Backspace":
      return mode.input === ""
        ? { ...state, mode: { kind: "prompt" } }
        : { ...state, mode: { ...mode, input: Array.from(mode.input).slice(0, -1).join("") } };
    default:
      // Printable keys type themselves; named keys (`ArrowLeft`) are longer than one character.
      return Array.from(key).length === 1
        ? { ...state, mode: { ...mode, input: mode.input + key } }
        : state;
  }
}

/** A colon command: `:n` and `:p` change the file, `:q` quits; others are ignored. */
function colonKey(state: PagerState, key: string): PagerState | "quit" {
  const prompt: PagerMode = { kind: "prompt" };
  switch (key) {
    case "q":
    case "Q":
      return "quit";
    case "n":
      return state.fileIndex + 1 < state.files.length
        ? showFile(state, state.fileIndex + 1)
        : { ...state, mode: { kind: "message", text: "No next file" } };
    case "p":
      return state.fileIndex > 0
        ? showFile(state, state.fileIndex - 1)
        : { ...state, mode: { kind: "message", text: "No previous file" } };
    default:
      return { ...state, mode: prompt };
  }
}

function showFile(state: PagerState, fileIndex: number): PagerState {
  return { ...state, fileIndex, top: 0, firstScreen: true, mode: { kind: "prompt" } };
}

/** Runs a search for `pattern`; an empty pattern repeats the last search in the new direction. */
function runSearch(
  state: PagerState,
  pattern: string,
  backward: boolean,
  size: PagerSize,
): PagerState {
  let search: Search;
  if (pattern === "") {
    if (state.search === undefined) {
      return { ...state, mode: { kind: "message", text: "No previous regular expression" } };
    }
    search = { ...state.search, backward };
  } else {
    const translated = translatePattern(pattern, "extended");
    if (!translated.ok) {
      return { ...state, mode: { kind: "message", text: translated.error } };
    }
    const matcher = compileRegex(translated.regex, false);
    if (matcher === "too-complex") {
      return { ...state, mode: COMPLEX_PATTERN };
    }
    search = { pattern, matcher, backward };
  }
  return findMatch({ ...state, search }, size, search.backward, false);
}

/** `n` repeats the last search, `N` repeats it in the other direction. */
function repeatSearch(state: PagerState, size: PagerSize, reverse: boolean): PagerState {
  if (state.search === undefined) {
    return { ...state, mode: { kind: "message", text: "No previous regular expression" } };
  }
  return findMatch(state, size, state.search.backward !== reverse, true);
}

/**
 * Moves the line of the next match to the top of the screen. A new search starts at the top
 * line of the screen (forward) or at its bottom line (backward); a repeated one starts after or
 * before the top line, the line of the last match.
 */
function findMatch(
  state: PagerState,
  size: PagerSize,
  backward: boolean,
  repeated: boolean,
): PagerState {
  const { search } = state;
  if (search === undefined) {
    return state;
  }
  const { lines, rows, page } = layout(state, size);
  const top = shownTop(state, size);
  const topLine = rows[top]?.line ?? 0;
  const bottomLine = rows[Math.min(rows.length - 1, top + page - 1)]?.line;
  let start: number;
  if (backward) {
    start = repeated ? topLine - 1 : (bottomLine ?? topLine);
  } else {
    start = repeated ? topLine + 1 : topLine;
  }
  const step = backward ? -1 : 1;
  const budget = matchBudget();
  for (let line = start; line >= 0 && line < lines.length; line += step) {
    const found = search.matcher.search(Array.from(lines[line] ?? ""), 0, budget, true);
    if (found === "too-complex") {
      return { ...state, mode: COMPLEX_PATTERN };
    }
    if (found !== "none") {
      const top = rows.findIndex((row) => row.line === line);
      return { ...state, top, firstScreen: false, mode: { kind: "prompt" } };
    }
  }
  return { ...state, mode: { kind: "message", text: "Pattern not found" } };
}

/** The first row on the screen: the top row, but never after the file's last row. */
function shownTop(state: PagerState, size: PagerSize): number {
  const { rows } = layout(state, size);
  return Math.max(0, Math.min(state.top, rows.length - 1));
}

/** What the terminal shows for the pager at `size`. */
export function pagerView(state: PagerState, size: PagerSize): PagerView {
  const { rows, page, lastTop } = layout(state, size);
  const top = shownTop(state, size);
  const shown: PagerRow[] = [];
  const budget = matchBudget();
  for (let index = top; index < top + page; index++) {
    const row = rows[index];
    shown.push(
      row === undefined
        ? { kind: "tilde" }
        : { kind: "text", segments: highlight(row.text, state.search, budget) },
    );
  }
  return { rows: shown, ...promptLine(state, top >= lastTop) };
}

/**
 * The matches of `search` in `text` as segments, or the text alone. Like a global JavaScript
 * search, the next match starts where the last one ended, or one character later after an empty
 * one; empty matches are not highlighted. A search that runs out of `budget` highlights no more.
 */
function highlight(
  text: string,
  search: Search | undefined,
  budget: MatchBudget,
): readonly PagerSegment[] {
  if (search === undefined || text === "") {
    return [{ text, match: false }];
  }
  const characters = Array.from(text);
  const piece = (from: number, to: number) => characters.slice(from, to).join("");
  const segments: PagerSegment[] = [];
  let end = 0;
  let from = 0;
  while (from <= characters.length) {
    const found = search.matcher.search(characters, from, budget);
    if (found === "none" || found === "too-complex") {
      break;
    }
    from = found.end > found.start ? found.end : found.end + 1;
    if (found.end === found.start) {
      continue;
    }
    if (found.start > end) {
      segments.push({ text: piece(end, found.start), match: false });
    }
    segments.push({ text: piece(found.start, found.end), match: true });
    end = found.end;
  }
  if (end < characters.length) {
    segments.push({ text: piece(end, characters.length), match: false });
  }
  return segments;
}

/** less's short prompt, a search being typed, a message, or a game notice. */
function promptLine(state: PagerState, atEnd: boolean): Omit<PagerView, "rows"> {
  switch (state.mode.kind) {
    case "search":
      return {
        prompt: `${state.mode.backward ? "?" : "/"}${state.mode.input}`,
        typing: true,
        notice: undefined,
      };
    case "colon":
      return { prompt: ":", typing: true, notice: undefined };
    case "message":
      return { prompt: `${state.mode.text}  (press RETURN)`, typing: false, notice: undefined };
    case "notice":
      return { prompt: "", typing: false, notice: state.mode.notice };
    case "prompt":
      return { prompt: shortPrompt(state, atEnd), typing: false, notice: undefined };
  }
}

/**
 * less's default short prompt `?n?f%f .?m(%T %i of %m) ..?e(END) ?x- Next\: %x..%t`: on the first
 * screen of a file its name and, with several files, its number; at the end `(END)` and the next
 * file's name; `:` when that leaves nothing.
 */
export function shortPrompt(state: PagerState, atEnd: boolean): string {
  let prompt = "";
  const file = state.files[state.fileIndex];
  if (state.firstScreen) {
    if (file?.name !== undefined) {
      prompt += `${file.name} `;
    }
    if (state.files.length > 1) {
      prompt += `(file ${String(state.fileIndex + 1)} of ${String(state.files.length)}) `;
    }
  }
  if (atEnd) {
    prompt += "(END) ";
    const next = state.files[state.fileIndex + 1];
    if (next !== undefined) {
      prompt += `- Next: ${next.name ?? "-"}`;
    }
  }
  prompt = prompt.trimEnd();
  return prompt === "" ? ":" : prompt;
}
