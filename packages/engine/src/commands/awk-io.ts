// Input and output of `awk`: records from texts (`RS`), the fields of a record (`FS`), and the
// files that `print > file` writes. All texts hold one character for each byte (`awk-values.ts`).

import { openForReading } from "../fs-read";
import { writeFile, writeToOpenFile } from "../fs-write";
import type { CommandContext, CommandNotice } from "../interpreter";
import { MAX_TEXT_LENGTH } from "../limits";
import type { MatchBudget, RegexMatch } from "../regex";
import type { World } from "../world";
import type { AwkMatcher } from "./awk-regex";
import { fromBytes, toBytes } from "./awk-values";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";

/** The game cannot go on: the whole input stops with a notice. */
export class AwkStop extends Error {
  constructor(readonly notice: CommandNotice) {
    super("awk stops");
  }
}

/** An error that ends awk with status 2; `message` has no command name. */
export class AwkFatal extends Error {}

export const TOO_LARGE: CommandNotice = { key: "large-output-not-simulated" };
export const COMPLEX_PATTERN: CommandNotice = { key: "complex-pattern-not-simulated" };

/** What separates records or fields. */
export type Separator =
  /** `FS = " "`: runs of white space, also at the start and the end. */
  | { readonly kind: "space" }
  /** The empty text: every byte is a field, and records end at empty lines. */
  | { readonly kind: "empty" }
  | { readonly kind: "character"; readonly character: string }
  | { readonly kind: "regex"; readonly matcher: AwkMatcher };

/** Searches `matcher` in `text`; too many steps stop the game. */
export function searchFor(
  matcher: AwkMatcher,
  text: string,
  from: number,
  budget: MatchBudget,
): RegexMatch | undefined {
  const found = matcher.search(text, from, budget);
  if (found === "too-complex" || budget.steps < 0) {
    throw new AwkStop(COMPLEX_PATTERN);
  }
  return found === "none" ? undefined : found;
}

/** The parts of `text` between separators; empty for the empty text. */
export function splitFields(
  text: string,
  separator: Separator,
  paragraphs: boolean,
  budget: MatchBudget,
): string[] {
  if (text === "") {
    return [];
  }
  switch (separator.kind) {
    case "space":
      return text.split(/[ \t\n\v\f\r]+/u).filter((field) => field !== "");
    case "empty":
      return text.split("");
    case "character":
      // In paragraphs a newline always ends a field too.
      return (paragraphs ? text.split("\n") : [text]).flatMap((line) =>
        line.split(separator.character),
      );
    case "regex":
      return (paragraphs ? text.split("\n") : [text]).flatMap((line) =>
        splitAt(line, separator.matcher, budget),
      );
  }
}

function splitAt(text: string, matcher: AwkMatcher, budget: MatchBudget): string[] {
  const fields: string[] = [];
  let start = 0;
  let from = 0;
  while (from <= text.length) {
    const found = searchFor(matcher, text, from, budget);
    if (found === undefined) {
      break;
    }
    if (found.end === found.start) {
      // An empty match separates nothing.
      from = found.end + 1;
      continue;
    }
    fields.push(text.slice(start, found.start));
    start = found.end;
    from = found.end;
  }
  return [...fields, text.slice(start)];
}

/** An open input: its text and how much of it was read. */
export class RecordReader {
  private position = 0;

  constructor(private readonly text: string) {}

  /** The next record, or `undefined` at the end. */
  next(separator: Separator, budget: MatchBudget): string | undefined {
    if (separator.kind === "empty") {
      while (this.text[this.position] === "\n") {
        this.position++;
      }
    }
    if (this.position >= this.text.length) {
      return undefined;
    }
    const start = this.position;
    const end = this.recordEnd(separator, budget);
    this.position = end?.end ?? this.text.length;
    const record = this.text.slice(start, end?.start);
    // The last paragraph ends without the newline of its last line.
    return separator.kind === "empty" ? record.replace(/\n$/u, "") : record;
  }

  private recordEnd(separator: Separator, budget: MatchBudget): RegexMatch | undefined {
    const at = (character: string): RegexMatch | undefined => {
      const start = this.text.indexOf(character, this.position);
      return start < 0 ? undefined : { start, end: start + character.length };
    };
    switch (separator.kind) {
      case "empty": {
        const found = at("\n\n");
        let end = found?.end ?? 0;
        while (this.text[end] === "\n") {
          end++;
        }
        return found === undefined ? undefined : { start: found.start, end };
      }
      case "space":
        return at(" ");
      case "character":
        return at(separator.character);
      case "regex": {
        let from = this.position;
        let found = searchFor(separator.matcher, this.text, from, budget);
        while (found?.start === found?.end && found !== undefined && from < this.text.length) {
          from = found.end + 1;
          found = searchFor(separator.matcher, this.text, from, budget);
        }
        return found?.start === found?.end ? undefined : found;
      }
    }
  }
}

/** An output: it collects bytes, since a character may arrive in several parts. */
class AwkOutput {
  private pending = "";
  private written = 0;

  constructor(private readonly write: (text: string) => void) {}

  add(bytes: string): void {
    this.pending += bytes;
    this.written += bytes.length;
    if (this.written > MAX_TEXT_LENGTH) {
      throw new AwkStop(TOO_LARGE);
    }
  }

  flush(): void {
    const text = fromBytes(this.pending);
    if (text === undefined) {
      throw new AwkStop({ key: "invalid-utf8-not-simulated" });
    }
    this.pending = "";
    if (text !== "") {
      this.write(text);
    }
  }
}

/** The files awk reads and writes, by the names in the program. */
export class AwkFiles {
  world: World;
  private readonly stdout: AwkOutput;
  private readonly stderr: AwkOutput;
  private readonly outputs = new Map<string, AwkOutput>();
  private readonly inputs = new Map<string, RecordReader>();
  private standardInput: RecordReader | undefined;

  constructor(private readonly context: CommandContext) {
    this.world = context.world;
    this.stdout = new AwkOutput(context.stdout);
    this.stderr = new AwkOutput(context.stderr);
  }

  print(bytes: string): void {
    this.stdout.add(bytes);
  }

  /** `print > name` or `print >> name`; the first use opens the file. */
  printTo(name: string, append: boolean, bytes: string): void {
    const output = this.outputs.get(name) ?? this.openOutput(name, append);
    output.add(bytes);
    if (output === this.stderr) {
      this.stdout.flush();
      output.flush();
    }
  }

  private openOutput(name: string, append: boolean): AwkOutput {
    const output = this.newOutput(name, append);
    this.outputs.set(name, output);
    return output;
  }

  private newOutput(name: string, append: boolean): AwkOutput {
    if (name === "/dev/stdout" || name === "-") {
      return this.stdout;
    }
    if (name === "/dev/stderr") {
      return this.stderr;
    }
    const { session, clock } = this.context;
    const written = writeFile(
      this.world,
      session,
      { path: this.path(name), text: "", mode: append ? "append" : "truncate" },
      clock,
    );
    if (!written.ok) {
      const reason =
        written.error === "EISDIR" ? "Is a directory" : LOOKUP_ERROR_MESSAGES[written.error];
      throw new AwkFatal(`cannot open "${this.path(name)}" for output (${reason})`);
    }
    this.world = written.world;
    const { path } = written;
    return new AwkOutput((text) => {
      this.world = writeToOpenFile(this.world, session.host, path, text, clock);
    });
  }

  private path(name: string): string {
    const path = fromBytes(name);
    if (path === undefined) {
      throw new AwkStop({ key: "invalid-utf8-not-simulated" });
    }
    return path;
  }

  /** The input `name` for `getline < name`, or `undefined` if it cannot be read. */
  input(name: string): RecordReader | undefined {
    const open = this.inputs.get(name);
    if (open !== undefined) {
      return open;
    }
    const opened = this.open(name);
    if (!(opened instanceof RecordReader)) {
      return undefined;
    }
    this.inputs.set(name, opened);
    return opened;
  }

  /** Opens an operand; an error ends awk at once. */
  mainInput(name: string): RecordReader {
    const opened = this.open(name);
    if (opened instanceof RecordReader) {
      return opened;
    }
    throw new AwkFatal(
      opened === "Is a directory"
        ? `read error on ${this.path(name)} (${opened})`
        : `cannot open ${this.path(name)} (${opened})`,
    );
  }

  /** Opens a file or standard input (`-`); the error message if that fails. */
  private open(name: string): RecordReader | string {
    if (name === "-" || name === "/dev/stdin") {
      this.standardInput ??= this.readStandardInput();
      return this.standardInput;
    }
    // What the program wrote so far may be what it reads now.
    this.flushFiles();
    const opened = openForReading(this.world, this.context.session, this.path(name));
    if (!opened.ok) {
      return LOOKUP_ERROR_MESSAGES[opened.error];
    }
    return opened.opened.kind === "directory"
      ? "Is a directory"
      : new RecordReader(toBytes(opened.opened.content));
  }

  private readStandardInput(): RecordReader {
    const { stdin } = this.context;
    switch (stdin.kind) {
      case "terminal":
        throw new AwkStop({ key: "terminal-input-not-simulated" });
      case "directory":
        throw new AwkFatal("read error on /dev/stdin (Is a directory)");
      case "text":
        return new RecordReader(toBytes(stdin.text));
    }
  }

  /** `close(name)`: 0, or -1 if nothing with the name is open. */
  close(name: string): number {
    const output = this.outputs.get(name);
    output?.flush();
    const wasOutput = this.outputs.delete(name);
    const wasInput = this.inputs.delete(name);
    return wasOutput || wasInput ? 0 : -1;
  }

  private flushFiles(): void {
    for (const output of this.outputs.values()) {
      if (output !== this.stdout) {
        output.flush();
      }
    }
  }

  /** Writes everything that is still pending. */
  flush(): void {
    this.stdout.flush();
    this.flushFiles();
  }
}
