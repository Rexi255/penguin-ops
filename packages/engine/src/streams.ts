// The standard streams of the shell's commands (ADR 0049, ADR 0187). Every command writes to an
// `Output`: the terminal, the pipe to the next command, the text of a command substitution, or the
// `CommandStreams` of the compound command around it, whose redirections hold for all commands
// inside. Text on standard input is shared by the commands that read it one after the other, so
// that each `read` in a loop takes the next line.

import type { Clock } from "./clock";
import { readOpenFile } from "./fs-read";
import { writeToOpenFile } from "./fs-write";
import type {
  CommandTerminal,
  OpenFile,
  OutputFile,
  OutputStream,
  StandardInput,
} from "./interpreter";
import type { World } from "./world";

/** Where a command writes its output. */
export interface Output {
  write(stream: OutputStream, text: string): void;
  /** The terminal if `stream` goes to it. */
  terminal(stream: OutputStream): CommandTerminal | undefined;
  /** The file that `stream` goes to, if it goes to one. */
  file(stream: OutputStream): OutputFile | undefined;
  /** Adds the output kept for files to them in `world`, in the order it was written. */
  flush(world: World): World;
}

/** Collects standard output, for a pipe or `$(…)`; standard error goes on to `parent`. */
export class Capture implements Output {
  text = "";

  constructor(private readonly parent: Output) {}

  write(stream: OutputStream, text: string): void {
    if (stream === "stdout") {
      this.text += text;
    } else {
      this.parent.write(stream, text);
    }
  }

  terminal(stream: OutputStream): CommandTerminal | undefined {
    return stream === "stdout" ? undefined : this.parent.terminal(stream);
  }

  file(stream: OutputStream): OutputFile | undefined {
    return stream === "stdout" ? undefined : this.parent.file(stream);
  }

  flush(world: World): World {
    return this.parent.flush(world);
  }
}

/** Text on standard input that several commands read one after the other. */
export class SharedText {
  constructor(
    private rest: string,
    private readonly file: OpenFile | undefined,
  ) {}

  /**
   * The text for one command. The command takes all of it as soon as it looks at `text`; until
   * then the text stays for the commands after it.
   */
  view(): StandardInput {
    let taken: string | undefined;
    const take = (): string => {
      taken ??= this.consume((rest) => rest.length);
      return taken;
    };
    return {
      kind: "text",
      get text() {
        return take();
      },
      consume: (measure) => this.consume(measure),
      ...(this.file === undefined ? {} : { file: this.file }),
    };
  }

  private consume(measure: (rest: string) => number): string {
    const length = measure(this.rest);
    const taken = this.rest.slice(0, length);
    this.rest = this.rest.slice(length);
    return taken;
  }
}

/** Standard input before a command starts: given, shared text, or a file that `<` opened. */
export type Input =
  | { readonly kind: "terminal" | "directory" }
  | { readonly kind: "shared"; readonly source: SharedText }
  | ({ readonly kind: "file" } & OpenFile);

/** The input that reads the text `text`. */
export function textInput(text: string, file?: OpenFile): Input {
  return { kind: "shared", source: new SharedText(text, file) };
}

/** The input of a command that got `stdin`, for the commands it runs. */
export function inputOf(stdin: StandardInput): Input {
  switch (stdin.kind) {
    case "terminal":
    case "directory":
      return { kind: stdin.kind };
    case "text":
      // The commands take the text from the command's own view of it.
      return { kind: "shared", source: new ForwardedText(stdin) };
  }
}

/** The text of a command's own standard input, for the commands it runs. */
class ForwardedText extends SharedText {
  constructor(private readonly stdin: StandardInput & { readonly kind: "text" }) {
    super("", undefined);
  }

  override view(): StandardInput {
    return this.stdin;
  }
}

/** Where a stream goes: nowhere (`/dev/null`), to a file, or to a stream of the output around. */
type Sink =
  | { readonly kind: "discarded" }
  | { readonly kind: "file"; readonly file: OutputFile }
  | { readonly kind: "outer"; readonly stream: OutputStream };

/** Where the output to `/dev/null` goes: nowhere. */
export const DISCARDED: Sink = { kind: "discarded" };

/**
 * The standard streams of one command after its redirections. A file opened with `<` is read
 * only when the command starts, so it sees what later redirections did to it (`< f > f` reads
 * the emptied file). Output to the terminal or the pipe goes on at once; output to a file is
 * kept in order and added to the files by `flush`, because a command works on its own copy of the
 * world while it runs.
 */
export class CommandStreams implements Output {
  private readonly sinks: Record<OutputStream, Sink> = {
    stdout: { kind: "outer", stream: "stdout" },
    stderr: { kind: "outer", stream: "stderr" },
  };
  private readonly pending: { file: OpenFile; text: string }[] = [];

  constructor(
    private input: Input,
    private readonly output: Output,
    private readonly clock: Clock,
  ) {}

  /** Reads standard input from `input` from now on. */
  readFrom(input: Input): void {
    this.input = input;
  }

  /** Sends the output of `stream` to `sink` from now on. */
  redirect(stream: OutputStream, sink: Sink): void {
    this.sinks[stream] = sink;
  }

  /** Sends the output of `stream` where `source` goes now, like `2>&1`. */
  duplicate(stream: OutputStream, source: OutputStream): void {
    this.sinks[stream] = this.sinks[source];
  }

  terminal(stream: OutputStream): CommandTerminal | undefined {
    const sink = this.sinks[stream];
    return sink.kind === "outer" ? this.output.terminal(sink.stream) : undefined;
  }

  file(stream: OutputStream): OutputFile | undefined {
    const sink = this.sinks[stream];
    switch (sink.kind) {
      case "discarded":
        return undefined;
      case "file":
        return sink.file;
      case "outer":
        return this.output.file(sink.stream);
    }
  }

  /** The input for the commands inside a compound command; a file is read from `world` now. */
  innerInput(world: World): Input {
    const input = this.input;
    if (input.kind !== "file") {
      return input;
    }
    const file: OpenFile = { host: input.host, path: input.path };
    return textInput(readOpenFile(world, file.host, file.path), file);
  }

  /** The standard input for a simple command. */
  stdin(world: World): StandardInput {
    const input = this.innerInput(world);
    switch (input.kind) {
      case "terminal":
      case "directory":
        return { kind: input.kind };
      case "shared":
        return input.source.view();
      case "file":
        throw new Error("an opened file is read before");
    }
  }

  write(stream: OutputStream, text: string): void {
    const sink = this.sinks[stream];
    if (sink.kind === "outer") {
      this.output.write(sink.stream, text);
      return;
    }
    if (text === "" || sink.kind === "discarded") {
      return;
    }
    const { file } = sink;
    const last = this.pending.at(-1);
    // Two redirections to the same file (`> f 2>> f`) share one chunk while they take turns.
    if (last?.file.host === file.host && last.file.path === file.path) {
      last.text += text;
    } else {
      this.pending.push({ file, text });
    }
  }

  flush(world: World): World {
    let current = world;
    for (const { file, text } of this.pending) {
      current = writeToOpenFile(current, file.host, file.path, text, this.clock);
    }
    this.pending.length = 0;
    return this.output.flush(current);
  }
}
