// How `grep` writes lines, following `prtext`, `prline` and `print_line_head` of grep 3.11: the
// heads with name, number and offset, context lines and the separators between groups of lines.

import { encodeUtf8 } from "../utf8";

/** The options that shape the output of lines. */
export interface LineFormat {
  readonly lineNumbers: boolean;
  readonly byteOffsets: boolean;
  /** `-T`: a tab before the text, and numbers as wide as the largest one that the file can have. */
  readonly initialTab: boolean;
  /** `-Z`: a NUL byte follows file names. */
  readonly nullAfterName: boolean;
  /** `-o`: only the parts that match. */
  readonly onlyMatching: boolean;
  /** Lines of context; `undefined` without an option for them, which also omits separators. */
  readonly before: number | undefined;
  readonly after: number | undefined;
  readonly groupSeparator: string | undefined;
}

/** The part of a line that a pattern matches, as offsets of its characters. */
export interface MatchedPart {
  readonly start: number;
  readonly end: number;
}

/** Whether grep selected a line or shows it as context. */
type LineKind = "selected" | "context";

const SEPARATORS: Readonly<Record<LineKind, string>> = { selected: ":", context: "-" };

/** The width of numbers with `-T` if grep cannot know the size of its input, such as a pipe. */
const UNKNOWN_SIZE_WIDTH = 19;

/** Writes the lines of all files; it remembers whether a separator is due. */
export class GrepOutput {
  private hasGroup = false;

  constructor(
    readonly format: LineFormat,
    readonly write: (text: string) => void,
    /** The parts of a line that match, for `-o`. */
    readonly matchedParts: (characters: readonly string[]) => readonly MatchedPart[],
  ) {}

  /** `name` with what follows it: `separator`, or a NUL byte with `-Z`. */
  nameHead(name: string, separator: string): string {
    return `${name}${this.format.nullAfterName ? "\0" : separator}`;
  }

  /** Whether a separator belongs before the next group of lines; from then on, one does. */
  startGroup(): boolean {
    const had = this.hasGroup;
    this.hasGroup = true;
    return had;
  }
}

/** Writes the lines of one file, in their order. `name` is undefined if grep shows no names. */
export class FileOutput {
  /** The index of the line after the last one written. */
  private next: number | undefined;
  /** How many lines of context after the last selected line are still due. */
  private pending = 0;
  /** The byte offset of the line `offsetLine`. */
  private offset = 0;
  private offsetLine = 0;
  private readonly numberWidth: number;

  constructor(
    private readonly output: GrepOutput,
    private readonly name: string | undefined,
    private readonly lines: readonly string[],
    /** The size of the file in bytes; undefined for a pipe. */
    size: number | undefined,
  ) {
    const { initialTab, lineNumbers } = output.format;
    if (!initialTab) {
      this.numberWidth = 0;
    } else if (size === undefined) {
      this.numberWidth = UNKNOWN_SIZE_WIDTH;
    } else {
      this.numberWidth = String(size + (lineNumbers ? 1 : 0)).length;
    }
  }

  /** Writes the selected line `index` with its context before it. */
  selected(index: number): void {
    const { before, after, groupSeparator } = this.output.format;
    this.contextUntil(index);
    const start = Math.max(index - (before ?? 0), this.next ?? 0);
    const follows = this.output.startGroup();
    const hasContext = before !== undefined || after !== undefined;
    if (hasContext && follows && start !== this.next && groupSeparator !== undefined) {
      this.output.write(`${groupSeparator}\n`);
    }
    for (let line = start; line < index; line++) {
      this.line(line, "context");
    }
    this.line(index, "selected");
    this.pending = after ?? 0;
  }

  /** Writes the context after the last selected line, up to the line `end`. */
  contextUntil(end: number): void {
    for (let line = this.next ?? 0; this.pending > 0 && line < end; line++) {
      this.line(line, "context");
      this.pending--;
    }
  }

  private line(index: number, kind: LineKind): void {
    this.next = index + 1;
    const line = this.lines[index] ?? "";
    if (!this.output.format.onlyMatching) {
      this.output.write(`${this.head(index, "", line, kind)}${line}\n`);
      return;
    }
    if (kind === "context") {
      return;
    }
    const characters = Array.from(line);
    for (const { start, end } of this.output.matchedParts(characters)) {
      const part = characters.slice(start, end).join("");
      const before = characters.slice(0, start).join("");
      this.output.write(`${this.head(index, before, part, kind)}${part}\n`);
    }
  }

  /** What stands before `text`, which follows `before` in the line `index`. */
  private head(index: number, before: string, text: string, kind: LineKind): string {
    const { lineNumbers, byteOffsets, initialTab } = this.output.format;
    const separator = SEPARATORS[kind];
    const number = (value: number) => `${String(value).padStart(this.numberWidth)}${separator}`;
    let head = this.name === undefined ? "" : this.output.nameHead(this.name, separator);
    if (lineNumbers) {
      head += number(index + 1);
    }
    if (byteOffsets) {
      head += number(this.lineOffset(index) + encodeUtf8(before).length);
    }
    return initialTab && head !== "" && text !== "" ? `${head}\t` : head;
  }

  /** The byte offset of the line `index`; the lines come in order. */
  private lineOffset(index: number): number {
    for (; this.offsetLine < index; this.offsetLine++) {
      this.offset += encodeUtf8(this.lines[this.offsetLine] ?? "").length + 1;
    }
    return this.offset;
  }
}
