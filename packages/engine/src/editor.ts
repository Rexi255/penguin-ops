// The editor `nano` 8.4 of Debian 13 (ADR 0195): what the player's keys do to the text, the prompts
// and the messages. Every function is pure: the UI keeps the state and passes keys and typed text,
// and `editor-view.ts` lays the state out on the screen. The editor cannot reach the world. To
// save or to leave, it gives a request, which the terminal passes to the waiting command
// (`commands/nano.ts`); what became of a save comes back with `answerEditor`.
//
// The behaviour and the messages follow nano's documentation and its source, whose code is not
// used here.

import {
  columnOf,
  countLines,
  type Edit,
  deleteAt,
  findText,
  insertAt,
  lineAt,
  lineCountText,
  linesOf,
  nextOffset,
  nextWord,
  offsetAt,
  type Place,
  placeAfter,
  placeBefore,
  previousOffset,
  previousWord,
} from "./editor-text";
import { MAX_TEXT_LENGTH } from "./limits";

/** The size of the terminal in character cells. */
export interface EditorSize {
  readonly rows: number;
  readonly columns: number;
}

/** What nano starts with: a file it read, or a new one. */
export interface EditorOpening {
  /** The name of the file as the player wrote it; "" for a new buffer without a name. */
  readonly name: string;
  readonly text: string;
  /** What nano says about the file, such as `Read 3 lines`. */
  readonly message: string;
  /** Where the cursor starts (`nano +LINE,COLUMN FILE`), counted from 1, as in `goToPosition`. */
  readonly position?: LinePosition;
  /** Whether the lines have numbers (`nano -l`). */
  readonly lineNumbers: boolean;
  /** With several files: which one this is, out of how many that are still open. */
  readonly buffers?: { readonly number: number; readonly total: number };
  /** Whether the same `nano` had another file open before, whose cut text it keeps. */
  readonly isNextFile: boolean;
}

/** A line and a column counted from 1; 0 leaves it as it is, negative ones count from the end. */
export interface LinePosition {
  readonly line: number;
  readonly column: number;
}

/** What the editor asks the command for: to save the text, or to close the file. */
export type EditorRequest = SaveRequest | { readonly kind: "close" };

export interface SaveRequest {
  readonly kind: "save";
  readonly name: string;
  readonly text: string;
  /** Whether the player already agreed to another name and to replacing an existing file. */
  readonly confirmed: boolean;
  /** Whether nano closes the file once it is saved. */
  readonly closes: boolean;
}

/** What became of a save. */
export type EditorReply =
  | { readonly kind: "saved"; readonly name: string }
  | { readonly kind: "failed"; readonly message: string }
  /** The name is not the file's own: nano asks about the new name, an existing file, or both. */
  | { readonly kind: "unconfirmed"; readonly renames: boolean; readonly exists: boolean };

/** What the editor of the UI must show while `nano` waits for the player. */
export interface EditorSession {
  readonly opening: EditorOpening;
  /** The answer to the last request; missing while the file has just been opened. */
  readonly reply?: EditorReply;
}

/** Something of nano that the game does not simulate, or its help, in the player's language. */
export type EditorNotice =
  | { readonly kind: "key"; readonly key: string }
  | { readonly kind: "help" }
  | { readonly kind: "large-text" };

/** The last action, which the next one of the same kind may continue. */
type Action = "add" | "backspace" | "delete" | "cut" | "copy";

/** A change that `M-U` takes back and `M-E` makes again. */
interface Change {
  readonly what: string;
  readonly before: Edit;
  readonly after: Edit;
}

/** What the status bar asks for: a text, or yes or no. */
export type EditorMode =
  | { readonly kind: "edit" }
  | PromptMode
  | { readonly kind: "question"; readonly question: EditorQuestion };

export interface PromptMode {
  readonly kind: "prompt";
  readonly prompt: "write" | "search" | "search-backwards" | "go-to-line";
  readonly answer: string;
  /** The cursor as an offset in the answer. */
  readonly x: number;
  /** Whether nano closes the file after it was written. */
  readonly closes: boolean;
}

export type EditorQuestion =
  | { readonly kind: "save-modified" }
  | {
      readonly kind: "different-name" | "overwrite";
      readonly save: SaveRequest;
      /** Whether a file with the name exists, which needs a question of its own. */
      readonly exists: boolean;
    };

export interface EditorState extends Place {
  readonly name: string;
  readonly lines: readonly string[];
  /** The column that Up and Down try to reach (`placewewant`). */
  readonly wanted: number;
  /** The first line on the screen, or where the line of the cursor should be. */
  readonly top: number | "centre" | "centre-or-end";
  readonly isModified: boolean;
  readonly lineNumbers: boolean;
  readonly buffers: EditorOpening["buffers"];
  /** What `^K` and `M-6` took and `^U` puts back. */
  readonly cutText: string;
  readonly done: readonly Change[];
  readonly undone: readonly Change[];
  /** The last change when the file was opened or saved. */
  readonly savedChange: Change | undefined;
  readonly action: Action | undefined;
  /** The last text searched for; "" before the first search. */
  readonly searched: string;
  /** The text the search just found, highlighted until the next key. */
  readonly found: (Place & { readonly length: number }) | undefined;
  readonly mode: EditorMode;
  /** The message in the status bar; it goes away after `keysLeft` more keys. */
  readonly message: { readonly text: string; readonly keysLeft: number } | undefined;
  readonly notice: EditorNotice | undefined;
  /** The save whose answer the editor waits for. */
  readonly saving: SaveRequest | undefined;
}

/** The state after a key, and what the command must do now. */
export interface EditorStep {
  readonly state: EditorState;
  readonly request?: EditorRequest;
}

/** How many keys a message in the status bar stays. */
const MESSAGE_KEYS = 20;

/** Rows of the title bar, and of the status bar with the two lines of shortcuts. */
const TITLE_ROWS = 1;
const BOTTOM_ROWS = 3;

/** Below these heights nano leaves out the shortcuts and the title bar. */
const MIN_ROWS_FOR_SHORTCUTS = 5;
const MIN_ROWS_FOR_TITLE = 3;

const EDIT: EditorMode = { kind: "edit" };

/** How nano divides a terminal with `rows` rows. */
export function editorRows(rows: number): {
  readonly title: number;
  readonly text: number;
  readonly shortcuts: number;
} {
  const title = rows < MIN_ROWS_FOR_TITLE ? 0 : TITLE_ROWS;
  const bottom = rows < MIN_ROWS_FOR_SHORTCUTS ? 1 : BOTTOM_ROWS;
  return { title, text: Math.max(1, rows - title - bottom), shortcuts: bottom - 1 };
}

/**
 * Opens a file in the editor. `before` is the editor that was open last: if the same `nano` goes on
 * with its next file, what was cut there and searched for stays.
 */
export function openEditor(opening: EditorOpening, before?: EditorState): EditorState {
  const previous = opening.isNextFile ? before : undefined;
  const state: EditorState = {
    name: opening.name,
    lines: linesOf(opening.text),
    y: 0,
    x: 0,
    wanted: 0,
    top: 0,
    isModified: false,
    lineNumbers: previous?.lineNumbers ?? opening.lineNumbers,
    buffers: opening.buffers,
    cutText: previous?.cutText ?? "",
    done: [],
    undone: [],
    savedChange: undefined,
    action: undefined,
    searched: previous?.searched ?? "",
    found: undefined,
    mode: EDIT,
    message: { text: opening.message, keysLeft: MESSAGE_KEYS },
    notice: undefined,
    saving: undefined,
  };
  const { position } = opening;
  return position === undefined
    ? state
    : { ...goToPosition(state, position), top: "centre-or-end" };
}

/** Goes on after the command answered the last save. */
export function answerEditor(state: EditorState, reply: EditorReply): EditorState {
  const { saving } = state;
  if (saving === undefined) {
    return state;
  }
  const next: EditorState = { ...state, saving: undefined };
  switch (reply.kind) {
    case "saved":
      return say(
        {
          ...next,
          name: reply.name,
          isModified: false,
          savedChange: state.done.at(-1),
          action: undefined,
        },
        `Wrote ${lineCountText(countLines(state.lines))}`,
      );
    case "failed":
      return say(next, reply.message);
    case "unconfirmed": {
      const kind = reply.renames ? "different-name" : "overwrite";
      return ask(next, { kind, save: saving, exists: reply.exists });
    }
  }
}

/**
 * Types `text`: into the text, into the answer of a prompt, or as the answer to a question. Text
 * of more than one character is a paste.
 */
export function typeInEditor(state: EditorState, text: string, size: EditorSize): EditorStep {
  if (text === "") {
    return { state };
  }
  const { mode } = state;
  const next = beforeKey(state);
  switch (mode.kind) {
    case "question":
      return answerQuestion(state, mode.question, text.slice(0, 1).toLowerCase());
    case "prompt": {
      const typed = text.replace(/\n/gu, "");
      const answer = mode.answer.slice(0, mode.x) + typed + mode.answer.slice(mode.x);
      return { state: { ...state, mode: { ...mode, answer, x: mode.x + typed.length } } };
    }
    case "edit": {
      const isPaste = Array.from(text).length > 1;
      return { state: isPaste ? paste(next, text, size) : type(next, text, size) };
    }
  }
}

/**
 * A key that is not a typed character, named like nano names it: `^X` for Ctrl+X, `M-U` for
 * Alt+U, and the names of `KeyboardEvent.key` for the others (`Enter`, `ArrowUp`, `^ArrowLeft`).
 */
export function editorKey(state: EditorState, key: string, size: EditorSize): EditorStep {
  const { mode } = state;
  switch (mode.kind) {
    case "question":
      return answerQuestion(state, mode.question, key);
    case "prompt":
      return promptKey(state, mode, key, size);
    case "edit":
      return editKey(beforeKey(state), key, size);
  }
}

/** The state when the next key arrives in the text: messages get older, highlights go. */
function beforeKey(state: EditorState): EditorState {
  const { message } = state;
  const keysLeft = (message?.keysLeft ?? 0) - 1;
  return {
    ...state,
    found: undefined,
    notice: undefined,
    message: message === undefined || keysLeft <= 0 ? undefined : { ...message, keysLeft },
  };
}

function say(state: EditorState, text: string): EditorState {
  return { ...state, message: { text, keysLeft: MESSAGE_KEYS } };
}

function notify(state: EditorState, notice: EditorNotice): EditorState {
  return { ...state, mode: EDIT, message: undefined, notice };
}

function ask(state: EditorState, question: EditorQuestion): EditorState {
  return { ...state, message: undefined, notice: undefined, mode: { kind: "question", question } };
}

function prompt(
  state: EditorState,
  kind: PromptMode["prompt"],
  answer = "",
  closes = false,
): EditorState {
  const mode: PromptMode = { kind: "prompt", prompt: kind, answer, x: answer.length, closes };
  return { ...state, message: undefined, notice: undefined, mode };
}

/** Keys that nano knows by two names; the second is the one used below. */
const SAME_KEYS: Readonly<Record<string, string>> = {
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  ArrowDown: "Down",
  "^P": "Up",
  "^N": "Down",
  "^ArrowLeft": "^Left",
  "^ArrowRight": "^Right",
  "M- ": "^Left",
  "^ ": "^Right",
  "^A": "Home",
  "^E": "End",
  "^Y": "PageUp",
  "^V": "PageDown",
  "M-\\": "^Home",
  "M-/": "^End",
  "^D": "Delete",
  "^H": "Backspace",
  "^I": "Tab",
  "^M": "Enter",
  "^W": "^F",
  "^Q": "^B",
  "M-F": "M-W",
  "M-B": "M-Q",
  "M-G": "^/",
  "^_": "^/",
  "^7": "^/",
  "^4": "^\\",
  "M-R": "^\\",
  "M-^": "M-6",
};

/** Keys of nano whose functions the game does not simulate. */
const NOT_SIMULATED: ReadonlySet<string> = new Set([
  "^J",
  "^R",
  "^T",
  "^\\",
  "^]",
  "^6",
  "^^",
  "^ArrowUp",
  "^ArrowDown",
  "^Delete",
  "Insert",
  ..."ACDHIJKLMOPSTVXYZ0123456789()[]{}<>,.:;'\"#$%-_+=|".split("").map((key) => `M-${key}`),
  ...["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown"].map(
    (key) => `M-${key}`,
  ),
  ...["Home", "End", "Insert", "Delete", "Backspace"].map((key) => `M-${key}`),
]);

/** A key while the player edits the text. */
function editKey(state: EditorState, pressed: string, size: EditorSize): EditorStep {
  const key = SAME_KEYS[pressed] ?? pressed;
  const { lines, x, y } = state;
  const line = lineAt(lines, y);
  const step = (place: Place): EditorStep => ({ state: moveTo(state, place, size) });
  switch (key) {
    case "Left":
      return step(placeBefore(lines, state));
    case "Right":
      return step(placeAfter(lines, state));
    case "^Left":
      return step(previousWord(lines, state));
    case "^Right":
      return step(nextWord(lines, state));
    case "Home":
      return step({ y, x: 0 });
    case "End":
      return step({ y, x: line.length });
    case "^Home":
      return step({ y: 0, x: 0 });
    case "^End":
      return { state: goToEnd(state, size) };
    case "Up":
      return { state: moveLines(state, -1, size) };
    case "Down":
      return { state: moveLines(state, 1, size) };
    case "PageUp":
      return { state: movePage(state, -1, size) };
    case "PageDown":
      return { state: movePage(state, 1, size) };
    case "Enter":
      return { state: change(state, "line break", insertAt(lines, state, "\n"), size) };
    case "Tab":
      return { state: type(state, "\t", size) };
    case "Backspace":
      return { state: backspace(state, size) };
    case "Delete": {
      const edit = deleteAt(lines, state);
      return { state: edit === undefined ? state : remove(state, "delete", edit, size) };
    }
    case "^K":
      return { state: cut(state, size) };
    case "M-6":
      return { state: copy(state, size) };
    case "^U":
      return {
        state:
          state.cutText === ""
            ? say(state, "Cutbuffer is empty")
            : paste(state, state.cutText, size),
      };
    case "M-U":
      return { state: undo(state, size) };
    case "M-E":
      return { state: redo(state, size) };
    case "^F":
      return { state: prompt(state, "search") };
    case "^B":
      return { state: prompt(state, "search-backwards") };
    case "M-W":
      return { state: searchAgain(state, false, size) };
    case "M-Q":
      return { state: searchAgain(state, true, size) };
    case "^/":
      return { state: prompt(state, "go-to-line") };
    case "^C":
      return { state: say(state, positionText(state, x)) };
    case "M-N": {
      const lineNumbers = !state.lineNumbers;
      const text = `Line numbering ${lineNumbers ? "enabled" : "disabled"}`;
      return { state: say({ ...state, lineNumbers }, text) };
    }
    case "^O":
      return { state: prompt(state, "write", state.name) };
    case "^S":
      return state.name === ""
        ? { state: prompt(state, "write") }
        : save(state, saveRequest(state, state.name, false));
    case "^X":
      return state.isModified
        ? { state: ask(state, { kind: "save-modified" }) }
        : { state, request: { kind: "close" } };
    case "^Z":
      return { state: say(state, "To suspend, type ^T^Z") };
    case "^L":
      return { state };
    case "^G":
      return { state: notify(state, { kind: "help" }) };
    default:
      return { state: unknownKey(state, key) };
  }
}

function unknownKey(state: EditorState, key: string): EditorState {
  if (NOT_SIMULATED.has(key)) {
    return notify(state, { kind: "key", key });
  }
  return /^(?:\^|M-)./u.test(key) ? say(state, `Unbound key: ${key}`) : state;
}

/** Moves the cursor to `place`; the screen follows it. */
function moveTo(state: EditorState, place: Place, size: EditorSize): EditorState {
  const wanted = columnOf(lineAt(state.lines, place.y), place.x);
  return follow({ ...state, ...place, wanted, action: undefined }, size);
}

/**
 * Scrolls the text so that the cursor is on the screen: as little as possible, or with its line in
 * the middle for a jump that left the screen.
 */
function follow(state: EditorState, { rows }: EditorSize, jumps = false): EditorState {
  const height = editorRows(rows).text;
  const top = topLine(state, height);
  if (state.y >= top && state.y < top + height) {
    return top === state.top ? state : { ...state, top };
  }
  if (jumps) {
    return { ...state, top: Math.max(0, state.y - Math.floor(height / 2)) };
  }
  return { ...state, top: state.y < top ? state.y : state.y - height + 1 };
}

/** The first line on a screen with `height` rows of text. */
export function topLine({ top, y, lines }: EditorState, height: number): number {
  if (typeof top === "number") {
    return top;
  }
  const middle = Math.floor(height / 2);
  const below = lines.length - 1 - y;
  // Near the end of the text, `nano +LINE` puts the last line at the bottom of the screen.
  const above = top === "centre-or-end" && below < middle ? height - 1 - below : middle;
  return Math.max(0, y - above);
}

function moveLines(state: EditorState, count: number, size: EditorSize): EditorState {
  const y = state.y + count;
  if (y < 0 || y >= state.lines.length) {
    return { ...state, action: undefined };
  }
  const x = offsetAt(lineAt(state.lines, y), state.wanted);
  return follow({ ...state, y, x, action: undefined }, size);
}

/** PageUp and PageDown: the text moves by the screen less two rows, the cursor stays in its row. */
function movePage(state: EditorState, direction: -1 | 1, size: EditorSize): EditorState {
  const height = editorRows(size.rows).text;
  const distance = height < 3 ? 1 : height - 2;
  const y = state.y + direction * distance;
  if (y < 0) {
    return moveTo(state, { y: 0, x: 0 }, size);
  }
  if (y >= state.lines.length) {
    return goToEnd(state, size);
  }
  const row = state.y - topLine(state, height);
  const x = offsetAt(lineAt(state.lines, y), state.wanted);
  return { ...state, y, x, top: Math.max(0, y - row), action: undefined };
}

/** The end of the text, with its last line at the bottom of the screen. */
function goToEnd(state: EditorState, size: EditorSize): EditorState {
  const height = editorRows(size.rows).text;
  const y = state.lines.length - 1;
  return { ...state, y, x: 0, wanted: 0, top: Math.max(0, y - height + 1), action: undefined };
}

/** The line and column that `position` means, clamped to the text; the line is centred. */
function goToPosition(state: EditorState, { line, column }: LinePosition): EditorState {
  const { lines } = state;
  const fromStart = line < 0 ? lines.length + line : (line === 0 ? state.y + 1 : line) - 1;
  const y = Math.min(Math.max(fromStart, 0), lines.length - 1);
  const target = lineAt(lines, y);
  const wantedColumn = column === 0 ? state.wanted + 1 : column;
  const columnFromStart =
    wantedColumn < 0 ? columnOf(target, target.length) + wantedColumn + 2 : wantedColumn;
  const wanted = Math.max(columnFromStart, 1) - 1;
  return { ...state, y, x: offsetAt(target, wanted), wanted, top: "centre", action: undefined };
}

/** Records a change of the text for `M-U`; with `joins` it belongs to the change before it. */
function change(
  state: EditorState,
  what: string,
  after: Edit,
  size: EditorSize,
  joins = false,
): EditorState {
  const last = joins ? state.done.at(-1) : undefined;
  const { lines, y, x } = state;
  const added: Change = { what, before: last?.before ?? { lines, y, x }, after };
  const done = [...(last === undefined ? state.done : state.done.slice(0, -1)), added];
  const wanted = columnOf(lineAt(after.lines, after.y), after.x);
  const changed = { ...state, ...after, wanted, done, undone: [], isModified: true };
  return follow({ ...changed, action: undefined }, size);
}

function type(state: EditorState, character: string, size: EditorSize): EditorState {
  const edit = insertAt(state.lines, state, character);
  if (character === "\n") {
    return change(state, "line break", edit, size);
  }
  const typed = change(state, "addition", edit, size, state.action === "add");
  return { ...typed, action: "add" };
}

function paste(state: EditorState, text: string, size: EditorSize): EditorState {
  const length = state.lines.reduce((sum, line) => sum + line.length + 1, text.length);
  if (length > MAX_TEXT_LENGTH) {
    return notify(state, { kind: "large-text" });
  }
  return change(state, "paste", insertAt(state.lines, state, text), size);
}

function backspace(state: EditorState, size: EditorSize): EditorState {
  const before = placeBefore(state.lines, state);
  if (before.y === state.y && before.x === state.x) {
    return state;
  }
  const edit = deleteAt(state.lines, before);
  return edit === undefined ? moveTo(state, before, size) : remove(state, "backspace", edit, size);
}

/** Removes one character or joins two lines. */
function remove(
  state: EditorState,
  action: "backspace" | "delete",
  edit: Edit,
  size: EditorSize,
): EditorState {
  if (edit.lines.length < state.lines.length) {
    return change(state, "line join", edit, size);
  }
  return { ...change(state, "deletion", edit, size, state.action === action), action };
}

/** `^K`: takes the line out of the text. Lines cut one after the other stay together. */
function cut(state: EditorState, size: EditorSize): EditorState {
  const { lines, y } = state;
  if (y === lines.length - 1) {
    return say(state, "Nothing was cut");
  }
  const joins = state.action === "cut";
  const cutText = `${joins ? state.cutText : ""}${lineAt(lines, y)}\n`;
  const after: Edit = { lines: lines.toSpliced(y, 1), y, x: 0 };
  return { ...change(state, "cut", after, size, joins), cutText, action: "cut" };
}

/** `M-6`: copies the line and goes to the next one. */
function copy(state: EditorState, size: EditorSize): EditorState {
  const { lines, y } = state;
  if (y === lines.length - 1) {
    return say(state, "Copied nothing");
  }
  const cutText = `${state.action === "copy" ? state.cutText : ""}${lineAt(lines, y)}\n`;
  const moved = moveTo(state, { y: y + 1, x: 0 }, size);
  return { ...moved, message: undefined, cutText, action: "copy" };
}

function undo(state: EditorState, size: EditorSize): EditorState {
  const last = state.done.at(-1);
  if (last === undefined) {
    return say(state, "Nothing to undo");
  }
  const done = state.done.slice(0, -1);
  const undone = [...state.undone, last];
  return say(goToChange({ ...state, done, undone }, last.before, size), `Undid ${last.what}`);
}

function redo(state: EditorState, size: EditorSize): EditorState {
  const last = state.undone.at(-1);
  if (last === undefined) {
    return say(state, "Nothing to redo");
  }
  const done = [...state.done, last];
  const undone = state.undone.slice(0, -1);
  return say(goToChange({ ...state, done, undone }, last.after, size), `Redid ${last.what}`);
}

function goToChange(state: EditorState, edit: Edit, size: EditorSize): EditorState {
  const wanted = columnOf(lineAt(edit.lines, edit.y), edit.x);
  const isModified = state.done.at(-1) !== state.savedChange;
  return follow({ ...state, ...edit, wanted, isModified, action: undefined }, size, true);
}

function searchAgain(state: EditorState, backwards: boolean, size: EditorSize): EditorState {
  return state.searched === ""
    ? say(state, "No current search pattern")
    : search(state, state.searched, backwards, size);
}

function search(
  state: EditorState,
  text: string,
  backwards: boolean,
  size: EditorSize,
): EditorState {
  const next: EditorState = { ...state, searched: text, message: undefined, action: undefined };
  const match = findText(state.lines, state, text, backwards);
  if (match === undefined) {
    const half = Math.floor(size.columns / 2);
    const shown = text.slice(0, offsetAt(text, half));
    return say(next, `"${shown}${shown === text ? "" : "..."}" not found`);
  }
  const { y, x, length, wrapped } = match;
  const wanted = columnOf(lineAt(state.lines, y), x);
  const found = follow({ ...next, y, x, wanted, found: { y, x, length } }, size, true);
  if (y === state.y && x === state.x) {
    return say(found, "This is the only occurrence");
  }
  return wrapped ? say(found, "Search Wrapped") : found;
}

/** What `^C` says about the cursor. */
function positionText({ lines, y }: EditorState, x: number): string {
  const line = lineAt(lines, y);
  const count = (texts: readonly string[]): number =>
    texts.reduce((sum, text) => sum + Array.from(text).length, texts.length - 1);
  const total = count(lines);
  const before = count([...lines.slice(0, y), line.slice(0, x)]);
  const column = columnOf(line, x) + 1;
  const width = columnOf(line, line.length) + 1;
  const percent = (part: number, whole: number): string =>
    String(whole === 0 ? 0 : Math.floor((100 * part) / whole));
  const lineText = String(y + 1).padStart(String(lines.length).length);
  const charText = String(before).padStart(String(total).length);
  return [
    `line ${lineText}/${String(lines.length)} (${percent(y + 1, lines.length).padStart(2)}%)`,
    `col ${String(column).padStart(2)}/${String(width).padStart(2)} (${percent(column, width).padStart(3)}%)`,
    `char ${charText}/${String(total)} (${percent(before, total).padStart(2)}%)`,
  ].join(", ");
}

function saveRequest(state: EditorState, name: string, closes: boolean): SaveRequest {
  return { kind: "save", name, text: state.lines.join("\n"), confirmed: false, closes };
}

function save(state: EditorState, request: SaveRequest): EditorStep {
  return { state: { ...state, mode: EDIT, saving: request }, request };
}

function cancel(state: EditorState): EditorState {
  return say({ ...state, mode: EDIT }, "Cancelled");
}

/** The functions in the shortcuts of the prompts that the game does not simulate. */
const PROMPT_KEYS_NOT_SIMULATED: Readonly<Record<PromptMode["prompt"], readonly string[]>> = {
  write: ["M-D", "M-M", "M-A", "M-P", "M-B", "^T"],
  search: ["M-C", "M-R", "M-B", "^R", "^P", "^N", "^T"],
  "search-backwards": ["M-C", "M-R", "M-B", "^R", "^P", "^N", "^T"],
  "go-to-line": ["^W", "^O", "^T"],
};

/** A key while the status bar asks for a text. */
function promptKey(
  state: EditorState,
  mode: PromptMode,
  key: string,
  size: EditorSize,
): EditorStep {
  const { answer, x } = mode;
  const edit = (text: string, cursor: number): EditorStep => ({
    state: { ...state, mode: { ...mode, answer: text, x: cursor } },
  });
  if (PROMPT_KEYS_NOT_SIMULATED[mode.prompt].includes(key)) {
    return { state: notify(state, { kind: "key", key }) };
  }
  if (mode.prompt === "go-to-line" && (key === "^Y" || key === "^V")) {
    return editKey({ ...state, mode: EDIT }, key === "^Y" ? "^Home" : "^End", size);
  }
  switch (SAME_KEYS[key] ?? key) {
    case "Enter":
      return answerPrompt(state, mode, size);
    case "^C":
      return { state: cancel(state) };
    case "^G":
      return { state: notify(state, { kind: "help" }) };
    case "Left":
      return edit(answer, previousOffset(answer, x));
    case "Right":
      return edit(answer, x < answer.length ? nextOffset(answer, x) : x);
    case "Home":
      return edit(answer, 0);
    case "End":
      return edit(answer, answer.length);
    case "Backspace": {
      const before = x === 0 ? 0 : previousOffset(answer, x);
      return edit(answer.slice(0, before) + answer.slice(x), before);
    }
    case "Delete":
      return x === answer.length
        ? { state }
        : edit(answer.slice(0, x) + answer.slice(nextOffset(answer, x)), x);
    case "^K":
      return edit("", 0);
    default:
      // nano beeps.
      return { state };
  }
}

/** Enter in a prompt. */
function answerPrompt(state: EditorState, mode: PromptMode, size: EditorSize): EditorStep {
  const { answer } = mode;
  const next: EditorState = { ...state, mode: EDIT };
  switch (mode.prompt) {
    case "write":
      return answer === ""
        ? { state: cancel(state) }
        : save(state, saveRequest(state, answer, mode.closes));
    case "search":
    case "search-backwards": {
      const text = answer === "" ? state.searched : answer;
      const backwards = mode.prompt === "search-backwards";
      return { state: text === "" ? cancel(state) : search(next, text, backwards, size) };
    }
    case "go-to-line": {
      if (answer === "") {
        return { state: cancel(state) };
      }
      const position = parseLinePosition(answer);
      if (position === undefined) {
        return { state: say(next, INVALID_POSITION) };
      }
      return { state: goToPosition(next, position) };
    }
  }
}

export const INVALID_POSITION = "Invalid line or column number";

/**
 * Reads `LINE`, `LINE,COLUMN` or `,COLUMN`, also with `.` or `:` instead of the comma; a missing
 * number is 0. `undefined` if it is not that.
 */
export function parseLinePosition(text: string): LinePosition | undefined {
  const match = /^ *([+-]?\d+)?(?:[,.:] *([+-]?\d+))?$/u.exec(text);
  if (match === null || (match[1] === undefined && match[2] === undefined)) {
    return undefined;
  }
  return { line: Number(match[1] ?? 0), column: Number(match[2] ?? 0) };
}

/** An answer to a question: y or n, or `^C` to cancel; nano beeps at others. */
function answerQuestion(state: EditorState, question: EditorQuestion, key: string): EditorStep {
  const isYes = key === "y" || key === "^Y";
  const isNo = key === "n" || key === "^N";
  if (key === "^G") {
    return { state: notify(state, { kind: "help" }) };
  }
  if (!isYes && !isNo && key !== "^C") {
    return { state };
  }
  if (question.kind === "save-modified") {
    if (isYes) {
      return { state: prompt(state, "write", state.name, true) };
    }
    return isNo
      ? { state: { ...state, mode: EDIT }, request: { kind: "close" } }
      : { state: cancel(state) };
  }
  const { save: request, exists } = question;
  if (!isYes) {
    return { state: prompt(state, "write", request.name, request.closes) };
  }
  if (question.kind === "different-name" && exists) {
    return { state: ask(state, { kind: "overwrite", save: request, exists }) };
  }
  return save(state, { ...request, confirmed: true });
}
