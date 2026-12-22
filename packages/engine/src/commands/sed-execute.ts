// Runs a parsed script of GNU `sed` 4.9, following `sed/execute.c`: the cycle that reads a line
// into the pattern space, runs the commands whose addresses match, prints the pattern space and
// then the texts queued by `a`, `r` and `R`; the hold space; the ranges; and the editing of files
// in place (`-i`), which writes a new file over the old one. A script that runs too long, such
// as `:a;ba`, stops with a game notice instead of freezing the game.

import type { CommandContext, CommandNotice } from "../interpreter";
import type { FileNode } from "../fs-node";
import { openForReading } from "../fs-read";
import { renameEntry } from "../fs-rename";
import { hostOf, replaceDirectory, resolveParent, withEntry } from "../fs-tree";
import { writeFile, writeToOpenFile } from "../fs-write";
import { MAX_TEXT_LENGTH } from "../limits";
import { ENDLESS } from "./head-tail";
import { lookup } from "../lookup";
import { splitPath } from "../path";
import { hasPermission } from "../permissions";
import { type GroupMatch, type MatchBudget, matchBudget, type PosixMatcher } from "../regex";
import { encodeUtf8 } from "../utf8";
import { replaceHostRoot, type World } from "../world";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { lastComponent } from "./file-names";
import {
  BAD_INPUT,
  BAD_USAGE,
  type CaseChange,
  PANIC,
  type ReplacementPart,
  type SedAction,
  type SedAddress,
  type SedCommand,
  SedError,
  type SedProgram,
  type SedRegex,
  type SimpleName,
} from "./sed-script";

/** The commands a run may execute before the game takes the script for an endless loop. */
const COMMAND_LIMIT = 1_000_000;

/** The random part of the name of sed's temporary file, which only an error message shows. */
const TEMPORARY_NAME = "sedXyZ4kQ";

/** Something in the script the game does not simulate, or a limit it reached. */
export class SedStop extends Error {
  constructor(readonly notice: CommandNotice) {
    super(`sed stops: ${notice.key}`);
  }
}

/** The options of a run. */
export interface SedSettings {
  readonly quiet: boolean;
  readonly separate: boolean;
  /** The suffix of `-i`: `undefined` without `-i`, the empty text for no backup. */
  readonly inPlace: string | undefined;
  /** `--follow-symlinks`: `-i` changes the target of a symbolic link. */
  readonly followsLinks: boolean;
  /** `-z`: lines end with NUL. */
  readonly nullData: boolean;
  readonly lineLength: number;
}

/** The pattern or hold space; `complete` tells whether its last line had a line end. */
interface Space {
  text: string;
  complete: boolean;
}

/** Where output goes; a last line without a line end gets one before more output follows. */
class SedOutput {
  private missingNewline = false;

  constructor(private readonly write: (text: string) => void) {}

  put(text: string): void {
    if (this.missingNewline) {
      this.missingNewline = false;
      this.write("\n");
    }
    if (text !== "") {
      this.write(text);
    }
  }

  line(text: string, complete: boolean, lineEnd: string): void {
    this.put(complete ? text + lineEnd : text);
    this.missingNewline = !complete;
  }
}

/** The input file that sed reads at the moment. */
interface InputFile {
  /** The name as the player wrote it. */
  readonly name: string;
  readonly lines: readonly Space[];
  next: number;
  /** What `-i` wrote so far for this file; `undefined` for other output. */
  edited: string | undefined;
}

/** The state of a range of a command. */
interface RangeState {
  active: boolean;
  /** Whether the range is over for good (`0,/re/`). */
  closed: boolean;
  end: number;
}

/** What follows a command: the next one, the next cycle, or the end of sed. */
type Flow =
  | { readonly kind: "next" }
  | { readonly kind: "jump"; readonly to: number }
  /** The end of the cycle with the automatic print. */
  | { readonly kind: "end-cycle" }
  /** A new cycle without the automatic print; `keep` runs it without reading a line (`D`). */
  | { readonly kind: "delete"; readonly keep: boolean }
  | { readonly kind: "quit"; readonly status: number; readonly prints: boolean };

const NEXT: Flow = { kind: "next" };
const END_CYCLE: Flow = { kind: "end-cycle" };
const DELETE: Flow = { kind: "delete", keep: false };

/** One run of a sed program over its input files. */
export class SedRun {
  /** The world with the changes made so far, also after an error. */
  world: World;
  private readonly stdout: SedOutput;
  private output: SedOutput;
  private readonly files = new Map<string, SedOutput>();
  private readonly budget: MatchBudget = matchBudget();
  private commandsLeft = COMMAND_LIMIT;
  private readonly lineEnd: string;
  private readonly quiet: boolean;
  private pattern: Space = { text: "", complete: true };
  private hold: Space = { text: "", complete: true };
  private readonly inputs: string[];
  private input: InputFile | undefined;
  /** The file of the line in the pattern space, while `$` may have opened the next one. */
  private fileName = "-";
  private lineNumber = 0;
  private replaced = false;
  private badInput = false;
  private lastRegex: PosixMatcher | undefined;
  private ranges = new Map<SedCommand, RangeState>();
  private appended: (() => void)[] = [];
  /** The lines `R` has not read yet, by file name. */
  private readonly lineFiles = new Map<string, Space[]>();

  constructor(
    private readonly context: CommandContext,
    private readonly program: SedProgram,
    private readonly settings: SedSettings,
    operands: readonly string[],
  ) {
    this.world = context.world;
    this.lineEnd = settings.nullData ? "\0" : "\n";
    this.quiet = settings.quiet || program.quiet;
    this.stdout = new SedOutput(context.stdout);
    this.output = this.stdout;
    this.inputs = operands.length === 0 ? ["-"] : [...operands];
  }

  /** Runs the program and returns the exit status; throws `SedError` and `SedStop`. */
  run(): number {
    this.openOutputs();
    let status = 0;
    let keep = false;
    while (keep || this.readLine()) {
      keep = false;
      const flow = this.cycle();
      if (flow.kind === "quit") {
        if (flow.prints && !this.quiet) {
          this.printPattern();
        }
        if (flow.prints) {
          this.flushAppended();
        }
        status = flow.status;
        break;
      }
      if (flow.kind === "delete") {
        keep = flow.keep;
      } else if (!this.quiet) {
        this.printPattern();
      }
      this.flushAppended();
    }
    this.closeInput();
    return this.badInput ? BAD_INPUT : status;
  }

  /** Creates or empties the files of `w` before the first line, like compile.c. */
  private openOutputs(): void {
    for (const { action } of this.program.commands) {
      const file =
        action.kind === "write" || action.kind === "substitute" ? action.file : undefined;
      if (file === undefined || this.files.has(file)) {
        continue;
      }
      if (file === "/dev/stdout") {
        this.files.set(file, this.stdout);
        continue;
      }
      if (file === "/dev/stderr") {
        this.files.set(file, new SedOutput(this.context.stderr));
        continue;
      }
      const { session, clock } = this.context;
      const written = writeFile(
        this.world,
        session,
        { path: file, text: "", mode: "truncate" },
        clock,
      );
      if (!written.ok) {
        const reason =
          written.error === "EISDIR" ? "Is a directory" : LOOKUP_ERROR_MESSAGES[written.error];
        throw new SedError(`couldn't open file ${file}: ${reason}`, PANIC);
      }
      this.world = written.world;
      const { path } = written;
      this.files.set(
        file,
        new SedOutput((text) => {
          this.world = writeToOpenFile(this.world, session.host, path, text, clock);
        }),
      );
    }
  }

  // Input.

  /** Reads the next line into the pattern space; false at the end of all files. */
  private readLine(append = false): boolean {
    while (this.input === undefined || this.input.next >= this.input.lines.length) {
      this.closeInput();
      if (!this.openNext()) {
        return false;
      }
    }
    const line = this.input.lines[this.input.next];
    this.input.next++;
    this.fileName = this.input.name;
    this.lineNumber++;
    this.replaced = false;
    const text = line?.text ?? "";
    this.pattern = {
      text: append ? this.pattern.text + this.lineEnd + text : text,
      complete: line?.complete ?? true,
    };
    this.checkLength(this.pattern.text);
    return true;
  }

  /** Opens the next file that can be read; false if there is none. */
  private openNext(): boolean {
    for (let name = this.inputs.shift(); name !== undefined; name = this.inputs.shift()) {
      const text = this.readInput(name);
      if (text === undefined) {
        continue;
      }
      const edits = this.settings.inPlace !== undefined && name !== "-";
      if (edits) {
        this.checkTemporary(name);
      }
      const input: InputFile = {
        name,
        lines: splitLines(text, this.lineEnd),
        next: 0,
        edited: edits ? "" : undefined,
      };
      this.input = input;
      if (this.settings.separate) {
        this.lineNumber = 0;
        this.ranges = new Map();
      }
      this.output = edits
        ? new SedOutput((written) => {
            input.edited = (input.edited ?? "") + written;
            this.checkLength(input.edited);
          })
        : this.stdout;
      return true;
    }
    return false;
  }

  /** The text of the input `name`, or `undefined` after the message that it cannot be read. */
  private readInput(name: string): string | undefined {
    if (name === "-") {
      return this.readStdin();
    }
    const opened = openForReading(this.world, this.context.session, name);
    if (!opened.ok) {
      this.context.stderr(
        `${this.context.name}: can't read ${name}: ${LOOKUP_ERROR_MESSAGES[opened.error]}\n`,
      );
      this.badInput = true;
      return undefined;
    }
    if (opened.opened.kind === "directory") {
      throw this.settings.inPlace === undefined
        ? new SedError(`read error on ${name}: Is a directory`, PANIC)
        : new SedError(`couldn't edit ${name}: not a regular file`, PANIC);
    }
    return opened.opened.content;
  }

  private readStdin(): string {
    const { stdin } = this.context;
    switch (stdin.kind) {
      case "terminal":
        throw new SedStop({ key: "terminal-input-not-simulated" });
      case "directory":
        throw new SedError("read error on stdin: Is a directory", PANIC);
      case "text":
        return stdin.text;
    }
  }

  /** Whether no line follows: in this file with `-s` and `-i`, else in all files. */
  private atEnd(): boolean {
    if (this.input !== undefined && this.input.next < this.input.lines.length) {
      return false;
    }
    if (this.settings.separate) {
      return true;
    }
    // Files that cannot be read and empty ones do not count, so sed looks ahead.
    while (this.input === undefined || this.input.next >= this.input.lines.length) {
      if (!this.openNext()) {
        return true;
      }
    }
    return false;
  }

  // Editing in place.

  /** sed writes to a temporary file next to `name`, for which the directory must be writable. */
  private checkTemporary(name: string): void {
    const { session } = this.context;
    const parent = resolveParent(hostOf(this.world, session).root, session, name);
    if (parent.kind === "entry" && !hasPermission(parent.directory, session.credentials, "write")) {
      throw new SedError(
        `couldn't open temporary file ${directoryPrefix(name) || "./"}${TEMPORARY_NAME}: Permission denied`,
        PANIC,
      );
    }
  }

  /** Ends the current file: with `-i`, its new content replaces it. */
  private closeInput(): void {
    const { input } = this;
    this.input = undefined;
    this.output = this.stdout;
    if (input?.edited === undefined) {
      return;
    }
    const { session, clock } = this.context;
    const { credentials } = session;
    const host = hostOf(this.world, session);
    const found = lookup(host.root, credentials, session.cwd, input.name);
    // Without `--follow-symlinks`, the new file takes the place of a symbolic link.
    const name = this.settings.followsLinks && found.ok ? found.path : input.name;
    if (!found.ok || found.node.kind !== "file") {
      return;
    }
    const old = found.node;
    const root = credentials.uid === 0;
    const inGroup = credentials.gid === old.group || credentials.groups.includes(old.group);
    const created: FileNode = {
      kind: "file",
      mode: old.mode,
      owner: root ? old.owner : credentials.uid,
      group: root || inGroup ? old.group : credentials.gid,
      mtime: clock.now(),
      content: input.edited,
    };
    const suffix = this.settings.inPlace ?? "";
    if (suffix !== "") {
      this.rename(name, backupName(name, suffix));
    }
    const parent = resolveParent(hostOf(this.world, session).root, session, name);
    if (parent.kind !== "entry") {
      return;
    }
    // The new file gets a name of its own first and is renamed over the old one, as sed does it.
    const temporary = `${directoryPrefix(name)}${TEMPORARY_NAME}`;
    const directory = withEntry(parent.directory, TEMPORARY_NAME, created, clock.now());
    const components = splitPath(parent.directoryPath).components;
    const before = this.world;
    this.world = replaceHostRoot(
      this.world,
      host.name,
      replaceDirectory(hostOf(this.world, session).root, components, directory),
    );
    try {
      this.rename(temporary, name);
    } catch (failure) {
      this.world = before;
      throw failure;
    }
  }

  private rename(from: string, to: string): void {
    const { session, clock } = this.context;
    const renamed = renameEntry(this.world, session, from, to, false, clock);
    if (!renamed.ok) {
      throw new SedError(`cannot rename ${from}: ${renameMessage(renamed.error)}`, PANIC);
    }
    this.world = renamed.world;
  }

  // Output.

  private printPattern(): void {
    this.output.line(this.pattern.text, this.pattern.complete, this.lineEnd);
  }

  private flushAppended(): void {
    const appended = this.appended;
    this.appended = [];
    for (const append of appended) {
      append();
    }
  }

  private fileOutput(file: string): SedOutput {
    return this.files.get(file) ?? this.stdout;
  }

  /** Stops with a game notice before a space grows without a limit. */
  private checkLength(text: string): void {
    this.commandsLeft -= text.length >> 4;
    if (text.length > MAX_TEXT_LENGTH) {
      throw new SedStop({ key: "large-output-not-simulated" });
    }
  }

  // Addresses.

  private selects(command: SedCommand): boolean {
    return this.inRange(command) !== command.negated;
  }

  /** execute.c's `match_address_p`. */
  private inRange(command: SedCommand): boolean {
    const { first, second } = command;
    if (second === undefined) {
      return first === undefined || this.matchesAddress(first);
    }
    let range = this.ranges.get(command);
    if (range === undefined) {
      range = { active: command.fromStart, closed: false, end: 0 };
      this.ranges.set(command, range);
    }
    if (range.active) {
      if (second.kind === "regex" || second.kind === "last") {
        if (this.matchesAddress(second)) {
          range.active = false;
          range.closed = command.fromStart;
        }
        return true;
      }
      if (this.lineNumber >= range.end) {
        range.active = false;
      }
      return this.lineNumber <= range.end;
    }
    if (range.closed || first === undefined || !this.matchesAddress(first)) {
      return false;
    }
    switch (second.kind) {
      case "line":
        range.end = second.line;
        break;
      case "offset":
        range.end = this.lineNumber + second.lines;
        break;
      case "multiple":
        range.end =
          second.of === 0
            ? this.lineNumber
            : (Math.floor(this.lineNumber / second.of) + 1) * second.of;
        break;
      case "step":
      case "regex":
      case "last":
        range.end = Infinity;
        break;
    }
    range.active = range.end > this.lineNumber;
    return true;
  }

  private matchesAddress(address: SedAddress): boolean {
    switch (address.kind) {
      case "line":
        return this.lineNumber === address.line;
      case "step":
        return address.step === 0
          ? this.lineNumber === address.first
          : this.lineNumber >= address.first &&
              (this.lineNumber - address.first) % address.step === 0;
      case "last":
        return this.atEnd();
      case "regex":
        return (
          this.search(this.matcher(address.regex), Array.from(this.pattern.text), 0, false) !==
          undefined
        );
      case "offset":
      case "multiple":
        return false;
    }
  }

  /** The matcher of `regex`, or the last one used for the empty expression. */
  private matcher(regex: SedRegex): PosixMatcher {
    const matcher = regex.matcher ?? this.lastRegex;
    if (matcher === undefined) {
      throw new SedError("-e expression #1, char 0: no previous regular expression", BAD_USAGE);
    }
    this.lastRegex = matcher;
    return matcher;
  }

  private search(
    matcher: PosixMatcher,
    characters: readonly string[],
    from: number,
    groups: boolean,
  ): GroupMatch | undefined {
    const found = matcher.search(characters, from, this.budget, groups);
    if (found === "too-complex") {
      throw new SedStop({ key: "complex-pattern-not-simulated" });
    }
    return found === "none" ? undefined : found;
  }

  // Commands.

  /** Runs the commands on the pattern space until the end of the cycle. */
  private cycle(): Flow {
    const { commands } = this.program;
    let index = 0;
    for (;;) {
      const command = commands[index];
      if (command === undefined) {
        return END_CYCLE;
      }
      this.commandsLeft--;
      if (this.commandsLeft < 0) {
        throw new SedStop(ENDLESS.stop);
      }
      const selected = this.selects(command);
      if (!selected) {
        index = command.action.kind === "block" ? command.action.end : index + 1;
        continue;
      }
      const flow = this.execute(command, command.action);
      if (flow.kind === "next") {
        index++;
      } else if (flow.kind === "jump") {
        index = flow.to;
      } else {
        return flow;
      }
    }
  }

  private execute(command: SedCommand, action: SedAction): Flow {
    switch (action.kind) {
      case "block":
      case "nothing":
        return NEXT;
      case "simple":
        return this.simple(action.name);
      case "text":
        return this.text(command, action.name, action.text);
      case "jump":
        if (action.name !== "b") {
          const replaced = this.replaced;
          this.replaced = false;
          if (replaced !== (action.name === "t")) {
            return NEXT;
          }
        }
        return { kind: "jump", to: action.to };
      case "list":
        this.output.put(listed(this.pattern.text, action.width ?? this.settings.lineLength));
        return NEXT;
      case "quit":
        return { kind: "quit", status: action.status, prints: action.prints };
      case "read":
        this.queueFile(action.file, action.line);
        return NEXT;
      case "write": {
        const end = action.firstLine ? this.pattern.text.indexOf(this.lineEnd) : -1;
        if (end >= 0) {
          this.fileOutput(action.file).line(this.pattern.text.slice(0, end), true, this.lineEnd);
        } else {
          const { text, complete } = this.pattern;
          this.fileOutput(action.file).line(text, complete || action.firstLine, this.lineEnd);
        }
        return NEXT;
      }
      case "translate": {
        const { map } = action;
        this.pattern.text = Array.from(
          this.pattern.text,
          (character) => map.get(character) ?? character,
        ).join("");
        return NEXT;
      }
      case "execute":
        throw new SedStop({ key: "option-not-simulated", option: "e" });
      case "substitute":
        this.substitute(action);
        return NEXT;
    }
  }

  private simple(name: SimpleName): Flow {
    const { pattern } = this;
    switch (name) {
      case "=":
        this.output.put(`${String(this.lineNumber)}\n`);
        return NEXT;
      case "d":
        return DELETE;
      case "D": {
        const end = pattern.text.indexOf(this.lineEnd);
        if (end < 0) {
          return DELETE;
        }
        pattern.text = pattern.text.slice(end + 1);
        return { kind: "delete", keep: true };
      }
      case "F":
        this.output.put(`${this.fileName}\n`);
        return NEXT;
      case "g":
        this.pattern = { ...this.hold };
        return NEXT;
      case "G":
        this.append(pattern, this.hold);
        return NEXT;
      case "h":
        this.hold = { ...pattern };
        return NEXT;
      case "H":
        this.append(this.hold, pattern);
        return NEXT;
      case "n":
      case "N":
        return this.nextLine(name === "N");
      case "p":
        this.printPattern();
        return NEXT;
      case "P": {
        const end = pattern.text.indexOf(this.lineEnd);
        const text = end < 0 ? pattern.text : pattern.text.slice(0, end);
        this.output.line(text, true, this.lineEnd);
        return NEXT;
      }
      case "x":
        this.pattern = this.hold;
        this.hold = pattern;
        return NEXT;
      case "z":
        pattern.text = "";
        return NEXT;
    }
  }

  private append(space: Space, added: Space): void {
    space.text += this.lineEnd + added.text;
    space.complete &&= added.complete;
    this.checkLength(space.text);
  }

  /** `n` and `N`; without a next line GNU sed prints the pattern space and ends the cycle. */
  private nextLine(append: boolean): Flow {
    if (this.atEnd()) {
      return END_CYCLE;
    }
    if (!append && !this.quiet) {
      this.printPattern();
    }
    this.flushAppended();
    this.readLine(append);
    return NEXT;
  }

  private text(command: SedCommand, name: "a" | "i" | "c", text: string): Flow {
    switch (name) {
      case "a":
        this.appended.push(() => {
          this.output.put(text);
        });
        return NEXT;
      case "i":
        this.output.put(text);
        return NEXT;
      case "c":
        // A range is replaced once, at its last line.
        if (command.second === undefined || this.ranges.get(command)?.active !== true) {
          this.output.put(text);
        }
        return DELETE;
    }
  }

  /** `r` and `R`: the file, or its next line, comes after the cycle; a missing file is empty. */
  private queueFile(file: string, line: boolean): void {
    if (!line) {
      this.appended.push(() => {
        this.output.put(this.readAppended(file));
      });
      return;
    }
    let lines = this.lineFiles.get(file);
    if (lines === undefined) {
      lines = splitLines(this.readAppended(file), this.lineEnd);
      this.lineFiles.set(file, lines);
    }
    const next = lines.shift();
    if (next !== undefined) {
      this.appended.push(() => {
        this.output.put(next.complete ? next.text + this.lineEnd : next.text);
      });
    }
  }

  private readAppended(file: string): string {
    if (file === "/dev/stdin") {
      return this.readStdin();
    }
    const opened = openForReading(this.world, this.context.session, file);
    if (!opened.ok) {
      return "";
    }
    if (opened.opened.kind === "directory") {
      throw new SedError(`read error on ${file}: Is a directory`, PANIC);
    }
    return opened.opened.content;
  }

  /** execute.c's `do_subst`. */
  private substitute(action: Extract<SedAction, { kind: "substitute" }>): void {
    if (action.execute) {
      throw new SedStop({ key: "option-not-simulated", option: "s///e" });
    }
    const matcher = this.matcher(action.regex);
    const characters = Array.from(this.pattern.text);
    const groups = action.replacement.some((part) => part.kind === "group" && part.number > 0);
    let result = "";
    let start = 0;
    let count = 0;
    let previousEnd = -1;
    let replaced = false;
    while (start <= characters.length) {
      const found = this.search(matcher, characters, start, groups);
      if (found === undefined) {
        break;
      }
      result += characters.slice(start, found.start).join("");
      const empty = found.start === found.end;
      // An empty match right after another match does not count.
      let done = false;
      if (!empty || found.start !== previousEnd) {
        count++;
        if (count < action.number) {
          result += characters.slice(found.start, found.end).join("");
        } else {
          result += replacementText(action.replacement, characters, found);
          replaced = true;
          done = !action.global;
        }
      }
      previousEnd = found.end;
      start = found.end;
      if (done) {
        break;
      }
      if (empty) {
        result += characters[start] ?? "";
        start++;
      }
      this.checkLength(result);
    }
    if (!replaced) {
      return;
    }
    this.pattern.text = result + characters.slice(start).join("");
    this.checkLength(this.pattern.text);
    this.replaced = true;
    if (action.print) {
      this.printPattern();
    }
    if (action.file !== undefined) {
      this.fileOutput(action.file).line(this.pattern.text, this.pattern.complete, this.lineEnd);
    }
  }
}

/** The replacement of a match: `\U`, `\L` and `\E` hold on, `\u` and `\l` change one character. */
function replacementText(
  parts: readonly ReplacementPart[],
  characters: readonly string[],
  match: GroupMatch,
): string {
  let mode: CaseChange = "E";
  let once: "u" | "l" | undefined;
  let result = "";
  for (const part of parts) {
    let text = "";
    switch (part.kind) {
      case "case":
        if (part.change === "u" || part.change === "l") {
          once = part.change;
        } else {
          mode = part.change;
          once = undefined;
        }
        continue;
      case "text":
        text = part.text;
        break;
      case "group": {
        const range = part.number === 0 ? match : match.groups[part.number - 1];
        text = range === undefined ? "" : characters.slice(range.start, range.end).join("");
        break;
      }
    }
    if (text === "") {
      continue;
    }
    if (mode !== "E") {
      text = mode === "U" ? text.toUpperCase() : text.toLowerCase();
    }
    if (once !== undefined) {
      const [first = "", ...rest] = Array.from(text);
      text = (once === "u" ? first.toUpperCase() : first.toLowerCase()) + rest.join("");
      once = undefined;
    }
    result += text;
  }
  return result;
}

/** Splits a text into lines; only the last one may lack its line end. */
function splitLines(text: string, lineEnd: string): Space[] {
  const parts = text.split(lineEnd);
  const last = parts.pop() ?? "";
  const lines = parts.map((line): Space => ({ text: line, complete: true }));
  if (last !== "") {
    lines.push({ text: last, complete: false });
  }
  return lines;
}

/** The C escapes of `l`. */
const LIST_ESCAPES: ReadonlyMap<number, string> = new Map([
  [0x07, "\\a"],
  [0x08, "\\b"],
  [0x09, "\\t"],
  [0x0a, "\\n"],
  [0x0b, "\\v"],
  [0x0c, "\\f"],
  [0x0d, "\\r"],
  [0x5c, "\\\\"],
]);

/** The output of `l`: every byte visible, lines wrapped at `length` (0: never), `$` at the end. */
function listed(text: string, length: number): string {
  let result = "";
  let width = 0;
  for (const byte of encodeUtf8(text)) {
    const shown =
      LIST_ESCAPES.get(byte) ??
      (byte >= 0x20 && byte < 0x7f
        ? String.fromCodePoint(byte)
        : `\\${byte.toString(8).padStart(3, "0")}`);
    if (length > 0 && width + shown.length > length - 1) {
      result += "\\\n";
      width = 0;
    }
    result += shown;
    width += shown.length;
  }
  return `${result}$\n`;
}

/** The directory part of `name` with its slash, or the empty text. */
function directoryPrefix(name: string): string {
  return name.slice(0, name.length - lastComponent(name).length);
}

/** execute.c's `get_backup_file_name`: every `*` in the suffix stands for the file's name. */
function backupName(name: string, suffix: string): string {
  const base = lastComponent(name);
  const backup = suffix.includes("*") ? suffix.replaceAll("*", () => base) : base + suffix;
  return backup.includes("/") ? backup : directoryPrefix(name) + backup;
}

function renameMessage(error: string): string {
  switch (error) {
    case "ENOENT":
    case "ENOTDIR":
    case "EACCES":
      return LOOKUP_ERROR_MESSAGES[error];
    case "EISDIR":
      return "Is a directory";
    default:
      return "Operation not permitted";
  }
}
