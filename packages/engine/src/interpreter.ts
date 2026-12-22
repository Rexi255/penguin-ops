// Interpreter of the shell, execution part (ADR 0007, ADR 0047): runs the syntax tree of the
// parser like bash. And-or lists run in order, `&&` and `||` look at the exit status of the
// previous pipeline, and the commands of a pipeline run one after the other with the output of
// one as the input of the next. Assignments set shell variables or, before a command name, only
// the variables that command sees. Redirections (ADR 0049) open their files from left to right
// before the command runs; the output for a file is added to it after the command. A command
// can stop the input with a game notice when the player uses something it does not simulate
// (ADR 0052).

import type { PagerFile } from "./pager";
import type { Clock, GameClock } from "./clock";
import { expandAssignment, expandWords, type UnsupportedParameter } from "./expand";
import { openForReading, readOpenFile } from "./fs-read";
import { writeFile, type WriteError, writeToOpenFile } from "./fs-write";
import { KNOWN_COMMANDS } from "./known-commands";
import { MAX_TEXT_LENGTH } from "./limits";
import type { AndOrList, Assignment, Pipeline, Redirection, Script, SimpleCommand } from "./parser";
import { type Session, setExported, setVariable } from "./session";
import type { World } from "./world";

/** The output streams of a command. */
export type OutputStream = "stdout" | "stderr";

/** A regular file that a redirection opened: its host and canonical absolute path. */
export interface OpenFile {
  readonly host: string;
  readonly path: string;
}

/** A regular file that standard output or standard error goes to (`>`, `>>`, `2>`, `2>>`). */
export interface OutputFile extends OpenFile {
  /** Whether the file was opened with `O_APPEND` (`>>`), so every write goes to its end. */
  readonly append: boolean;
}

/** The standard input of a command. */
export type StandardInput =
  /** The terminal. The game does not simulate typing into a running command. */
  | { readonly kind: "terminal" }
  /**
   * Text from the previous command of a pipeline, or the content of a file (`< file`) at the
   * time the command starts. `file` names that file; commands that refuse to read their own
   * output file (`cat < f >> f`) compare it with `CommandContext.stdoutFile` (ADR 0058).
   */
  | { readonly kind: "text"; readonly text: string; readonly file?: OpenFile }
  /** A directory (`< /tmp`): bash opens it, but every read fails with "Is a directory". */
  | { readonly kind: "directory" };

/**
 * The terminal the player types into. Commands that lay out their output for the screen (`ls`
 * in columns) need its width, which Linux programs get with the `TIOCGWINSZ` ioctl.
 */
export interface Terminal {
  /** The width of the terminal in character cells, a whole number from 1 on. */
  readonly columns: number;
}

/**
 * The terminal as a command whose standard output goes to it sees it: its width, and the
 * control functions that real programs reach with escape sequences (ADR 0056).
 */
export interface CommandTerminal extends Terminal {
  /**
   * Clears the screen like the terminfo capability `clear` of `xterm-256color`, and the
   * scrollback too if `clearsScrollback` is true (the capability `E3`). The shell reports it as
   * a `clear-screen` event at this point of the output.
   */
  readonly clearScreen: (clearsScrollback: boolean) => void;
  /**
   * Shows the text of a game command (`help`, `hint`) at this point of the output. The shell
   * reports it as a `game-output` event, and the UI writes the text in the player's language
   * (ADR 0103). Only the terminal has it: the game's texts are not output a pipe or a file could
   * take.
   */
  readonly showGameOutput: (output: GameOutput) => void;
  /**
   * Starts a full-screen program on the terminal (ADR 0007, ADR 0149). The shell reports it as a
   * `full-screen` event at this point of the output; the UI runs the program on the whole
   * terminal and shows the events after it once the player quits it.
   */
  readonly runFullScreen: (program: FullScreenProgram) => void;
}

/** A full-screen program the UI runs: the pager of `less` with its files (ADR 0149). */
export interface FullScreenProgram {
  readonly kind: "pager";
  readonly files: readonly PagerFile[];
}

/**
 * What a game command shows in the terminal (ADR 0103); the UI holds the texts. `help` shows an
 * overview of the game, `help NAME` a description of a command the game simulates
 * (`help-topic`) or that it does not know the name (`help-unknown`); `hint` shows the ticket's
 * next hint.
 */
export type GameOutput =
  | { readonly kind: "help" }
  | { readonly kind: "help-topic"; readonly topic: string }
  | { readonly kind: "help-unknown"; readonly topic: string }
  | { readonly kind: "hint" };

/** What a command gets when it runs. */
export interface CommandContext {
  readonly world: World;
  /** The session with the assignments written before the command name. */
  readonly session: Session;
  /** The command name as the player wrote it (after expansion). */
  readonly name: string;
  /** The arguments after the command name (after expansion). */
  readonly args: readonly string[];
  /** Where the command reads its input from. */
  readonly stdin: StandardInput;
  /**
   * The terminal if the command's standard output goes to it, like `isatty(1)`; `undefined` if
   * it goes to a pipe or a file. Some commands write differently then (`ls` in one column,
   * `clear` its escape sequences).
   */
  readonly terminal: CommandTerminal | undefined;
  /**
   * The file that standard output goes to after `>` or `>>`; `undefined` for the terminal, a pipe
   * and `/dev/null`. The file is known by its path (ADR 0058). Output to it is
   * added after the command, so the command must count what it wrote itself.
   */
  readonly stdoutFile: OutputFile | undefined;
  /** The game time; commands may read it (for example for mtimes), but never advance it. */
  readonly clock: Clock;
  /** Writes `text` to the command's standard output. */
  readonly stdout: (text: string) => void;
  /** Writes `text` to the command's standard error. */
  readonly stderr: (text: string) => void;
  /**
   * Runs another command like execvp(3) in a child process, for commands such as `xargs`,
   * `find -exec` and `env` (ADR 0185). Its output goes where this command's output goes.
   */
  readonly runCommand: (child: ChildCommand, options?: ChildOptions) => ChildResult;
  /**
   * Whether the shell knows a command called `name`: the game simulates it, or it is a real
   * command that gives a notice. `type`, `which` and `command -v` ask it.
   */
  readonly isCommand: (name: string) => boolean;
}

/** The command that `CommandContext.runCommand` runs, with the state it starts in. */
export interface ChildCommand {
  readonly name: string;
  readonly args: readonly string[];
  readonly world: World;
  /** The session the child sees; its changes to it are lost, like in any child process. */
  readonly session: Session;
  readonly stdin: StandardInput;
}

/** How `CommandContext.runCommand` runs a command. */
export interface ChildOptions {
  /**
   * Runs the command in the shell itself instead of a child process, as the builtin `command`
   * does: builtins that exist only inside bash are found too, and `ChildResult.session` holds
   * the changed session.
   */
  readonly inShell: boolean;
}

/**
 * How a child command ended: it ran, or no program has its name (the caller writes its own
 * message, such as `env: ‘foo’: No such file or directory`), or it met something the game does
 * not simulate. The caller must return the `stop` of the last case as its own result.
 */
export type ChildResult =
  | {
      readonly kind: "exit";
      readonly exitStatus: number;
      readonly world: World;
      /** The session after the command; the same as before unless `inShell` was set. */
      readonly session: Session;
    }
  | { readonly kind: "not-found" }
  | { readonly kind: "stop"; readonly stop: CommandStop };

/**
 * The player used an option of the real command that the game does not simulate yet. `option`
 * is its full name with dashes, such as `-Z` or `--almost-all`, also when it was abbreviated.
 */
export interface OptionNotSimulated {
  readonly key: "option-not-simulated";
  readonly option: string;
}

/**
 * The command would act on a shell variable whose effect the game does not simulate yet, such
 * as `CDPATH` for `cd`. `variable` is its name.
 */
export interface VariableNotSimulated {
  readonly key: "variable-not-simulated";
  readonly variable: string;
}

/**
 * The command would write bytes that are not valid UTF-8 (for example `echo -e '\xff'`). The
 * game's files and terminal hold text only (ADR 0053).
 */
export interface InvalidUtf8NotSimulated {
  readonly key: "invalid-utf8-not-simulated";
}

/**
 * The command would read from the terminal (`cat` without a file operand), where the player
 * would type its input and end it with Ctrl+D. The game does not simulate typing into a running
 * command (ADR 0047, ADR 0058).
 */
export interface TerminalInputNotSimulated {
  readonly key: "terminal-input-not-simulated";
}

/**
 * The command would run until the player presses Ctrl+C (`ping` without `-c`, `top`). The game
 * does not simulate commands that keep running (ADR 0185).
 */
export interface EndlessCommandNotSimulated {
  readonly key: "endless-command-not-simulated";
}

/**
 * A game notice from a command, with a message key; the UI renders it in the player's language.
 * Each key is one message, and the other fields are the values the message shows. Later
 * commands add keys to this union (ADR 0052).
 */
/**
 * A game command (`help`, `hint`) whose standard output goes to a pipe or a file: its text is
 * the game's, in the player's language, and only the terminal shows it (ADR 0103).
 */
export interface GameOutputNotSimulated {
  readonly key: "game-output-not-simulated";
}

/**
 * A real command that bash on Debian 13 would run, but that the game does not simulate
 * (`KNOWN_COMMANDS`, ADR 0130). The notice's `command` is its name.
 */
export interface CommandNotSimulated {
  readonly key: "command-not-simulated";
}

/**
 * The command would write more than `MAX_TEXT_LENGTH` characters to standard output and standard
 * error together (ADR 0172). The output before stays.
 */
export interface LargeOutputNotSimulated {
  readonly key: "large-output-not-simulated";
}

/**
 * A search pattern of `grep` is too complex for the game's matcher: its program would be too
 * long, or the search would take more steps than the game allows (ADR 0171).
 */
export interface ComplexPatternNotSimulated {
  readonly key: "complex-pattern-not-simulated";
}

export type CommandNotice =
  | CommandNotSimulated
  | ComplexPatternNotSimulated
  | EndlessCommandNotSimulated
  | LargeOutputNotSimulated
  | OptionNotSimulated
  | VariableNotSimulated
  | InvalidUtf8NotSimulated
  | TerminalInputNotSimulated
  | GameOutputNotSimulated;

/**
 * A command that ran: its exit status (a whole number from 0 to 255), and the changed world and
 * session if it changed them. A missing `world` or `session` means unchanged. The interpreter
 * sets the session's `exitStatus` itself.
 */
export interface CommandExit {
  readonly exitStatus: number;
  readonly world?: World;
  readonly session?: Session;
}

/**
 * A command that met something the game does not simulate. The interpreter reports `stop` as a
 * notice and stops the rest of the input like after an unsupported shell feature. The output it
 * wrote before stays. `world` holds the changes the command made before it stopped, such as the
 * files `rm` removed before it would ask a question (ADR 0061); a missing `world` means
 * unchanged.
 */
export interface CommandStop {
  readonly stop: CommandNotice;
  /** The command the notice names, when it is a child of the command that ran (`runCommand`). */
  readonly command?: string;
  readonly world?: World;
}

/**
 * A bash builtin that met an error after which bash discards the rest of the input
 * (`jump_to_top_level (DISCARD)`), such as `history 1 2` with "too many arguments" (ADR 0057).
 * The builtin has written its message. `session` holds the changes it made before the error; a
 * missing `session` means unchanged.
 *
 * Run by the shell itself, the rest of the input does not run, and the exit status becomes 1
 * unless it was already non-zero. In a pipeline the builtin runs in a subshell, which exits with
 * status 1, and the pipeline goes on.
 */
export interface CommandDiscard {
  readonly discard: true;
  readonly session?: Session;
}

/** What a command returns. */
export type CommandResult = CommandExit | CommandStop | CommandDiscard;

/** A simulated command. `defineCommand` builds commands with an option table on this. */
export type ShellCommand = (context: CommandContext) => CommandResult;

/** Finds the command for a command name, or `undefined` if there is none. */
export type CommandLookup = (name: string) => ShellCommand | undefined;

/** Shell features the interpreter does not simulate yet. */
export type UnsupportedExecution =
  | UnsupportedParameter
  /** Expanded words or a variable's value longer than `MAX_TEXT_LENGTH` (ADR 0172). */
  | "large-text"
  /** A word that bash would brace-expand, such as `{a,b}` or `{1..5}` (ADR 0174). */
  | "brace-expansion"
  /** A redirection of a file descriptor other than 0, 1 and 2, such as `3> file`. */
  | "file-descriptor"
  /** Output redirection of standard input (`0> file`), or input redirection of `1<` or `2<`. */
  | "reversed-redirection"
  /** A command name with a `/`, such as `./run.sh` or `/bin/ls`: needs executable files. */
  | "command-path";

/**
 * What the shell shows while it runs an input, in order: output of commands to the terminal,
 * screen clears, the texts of game commands, and game notices; the UI renders the last two in
 * the player's language. Consecutive
 * output to the same stream is merged into one event. A game notice is always the last event:
 * it stops the input.
 */
export type ShellEvent =
  | { readonly kind: "output"; readonly stream: OutputStream; readonly text: string }
  | {
      /**
       * A command cleared the terminal (`clear`): the UI empties the screen and moves the
       * cursor to the top left; the output after this event starts there (ADR 0056).
       */
      readonly kind: "clear-screen";
      /** Whether the scrollback is cleared too (`clear` without `-x`). */
      readonly clearsScrollback: boolean;
    }
  | {
      readonly kind: "unsupported";
      readonly feature: UnsupportedExecution;
      /** The offset in the input where the unsupported feature starts. */
      readonly start: number;
    }
  | {
      readonly kind: "notice";
      /** The command name as the player wrote it (after expansion). */
      readonly command: string;
      readonly notice: CommandNotice;
    }
  /** A game command showed its text (`CommandTerminal.showGameOutput`). */
  | { readonly kind: "game-output"; readonly output: GameOutput }
  /** A command started a full-screen program (`CommandTerminal.runFullScreen`). */
  | { readonly kind: "full-screen"; readonly program: FullScreenProgram };

/** What `runScript` needs. */
export interface ScriptRun {
  readonly world: World;
  readonly session: Session;
  readonly script: Script;
  readonly commands: CommandLookup;
  /** The game clock, which `runScript` advances by `TIME_PER_INPUT` before it runs the input. */
  readonly clock: GameClock;
  /** The terminal that shows the output. */
  readonly terminal: Terminal;
}

/** The state after an input: the changed world and session, and what the terminal shows. */
export interface ScriptResult {
  readonly world: World;
  /** The session after the input; its `exitStatus` is what `$?` expands to next. */
  readonly session: Session;
  readonly events: readonly ShellEvent[];
}

/** How far the game clock moves for each input the player runs: one second, in milliseconds. */
export const TIME_PER_INPUT = 1000;

/** The exit status of a command that bash cannot find. */
const COMMAND_NOT_FOUND = 127;

/** The exit status bash returns when an expansion error stops an input. */
const ABORT_STATUS = 1;

/** The exit status of a command whose redirection failed; the command does not run. */
const REDIRECTION_FAILED = 1;

/** The messages of the Linux error codes, as bash prints them after a failed redirection. */
const ERROR_MESSAGES: Readonly<Record<WriteError, string>> = {
  ENOENT: "No such file or directory",
  ENOTDIR: "Not a directory",
  EACCES: "Permission denied",
  ELOOP: "Too many levels of symbolic links",
  EISDIR: "Is a directory",
};

/** The standard input of a command that reads from the terminal. */
const TERMINAL: StandardInput = { kind: "terminal" };

/** A command wrote more than `MAX_TEXT_LENGTH` characters; the interpreter stops it. */
class OutputLimit extends Error {
  constructor() {
    super("the command wrote too much output");
  }
}

/**
 * Stops the rest of an input after an unsupported feature, as bash does after expansion errors.
 * `event` is the game notice that explains the stop.
 */
class Abort extends Error {
  constructor(readonly event: ShellEvent) {
    super(`stopped: ${event.kind}`);
  }
}

/**
 * Discards the rest of an input after a `CommandDiscard`. `state` is the state after the command,
 * with the exit status the shell had before it.
 */
class Discard extends Error {
  constructor(readonly state: ShellState) {
    super("discarded");
  }
}

/** What a command and its children share: everything but their own arguments and state. */
type SharedContext = Omit<CommandContext, keyof ChildCommand>;

/**
 * Builtins that exist only inside bash, so execvp(3) finds no program with their name. The
 * others, such as `echo`, `pwd` and `test`, are programs of coreutils too.
 */
export const SHELL_ONLY_BUILTINS: ReadonlySet<string> = new Set([
  ".",
  ":",
  "alias",
  "bg",
  "bind",
  "break",
  "builtin",
  "caller",
  "cd",
  "command",
  "compgen",
  "complete",
  "compopt",
  "continue",
  "declare",
  "dirs",
  "disown",
  "enable",
  "eval",
  "exec",
  "exit",
  "export",
  "fc",
  "fg",
  "getopts",
  "hash",
  "help",
  "hint",
  "history",
  "jobs",
  "let",
  "local",
  "logout",
  "mapfile",
  "popd",
  "pushd",
  "read",
  "readarray",
  "readonly",
  "return",
  "set",
  "shift",
  "shopt",
  "source",
  "suspend",
  "times",
  "trap",
  "type",
  "typeset",
  "ulimit",
  "umask",
  "unalias",
  "unset",
  "wait",
]);

/** The exit status of a subshell whose builtin discarded the input (`subshell_exit`). */
const DISCARD_STATUS = 1;

/** Stops the rest of an input after an unsupported shell feature at the offset `start`. */
function unsupported(feature: UnsupportedExecution, start: number): Abort {
  return new Abort({ kind: "unsupported", feature, start });
}

/** The world and the session between two commands. */
interface ShellState {
  readonly world: World;
  readonly session: Session;
}

/**
 * Runs `script` like an interactive bash runs one input:
 *
 * - The game clock moves forward by `TIME_PER_INPUT` first, once per input, so files changed by
 *   different inputs get different mtimes.
 * - And-or lists run in order. `&&` runs the next pipeline only after exit status 0, `||` only
 *   after any other status; a skipped pipeline keeps the status of the previous one.
 * - A pipeline runs its commands from left to right. The standard output of each command is the
 *   standard input of the next; standard error and the output of the last command go to the
 *   terminal. Its exit status is that of the last command. In a pipeline of two or more commands
 *   every command runs in a subshell: their changes to the session (variables, working
 *   directory) are lost, while their changes to the world (files) stay.
 * - A simple command expands its words first, then its assignments from left to right. Without a
 *   command name the assignments set shell variables (exit status 0). Before a command name
 *   they set the variables only for that command and are restored afterwards.
 * - Redirections come next, from left to right, with the variables of the assignments: `<` opens
 *   a file or directory for reading, `>` creates or empties a file, `>>` creates a file or keeps
 *   its content; `2>` and `2>>` redirect standard error. Each target must expand to exactly one
 *   field (else `bash: WORD: ambiguous redirect`). The first redirection that fails writes
 *   `bash: PATH: MESSAGE` to the standard error as redirected so far and gives exit status 1;
 *   the command does not run, but the files opened before stay. A later redirection of the same
 *   stream wins, and a redirection of standard input or output wins over the pipe.
 * - The output to a file is added to it after the command, in the order the command wrote it.
 * - An unknown command writes `bash: NAME: command not found` (after its redirections) and has
 *   exit status 127.
 *
 * Expansion errors, redirections of file descriptors other than 0, 1 and 2, reversed
 * redirections (`0>`, `1<`) and command names with a `/` stop the rest of the input with an
 * "unsupported" event and exit status 1. A command that returns a `CommandStop` stops it the
 * same way with a "notice" event, after the files its redirections opened and the standard
 * error it wrote. A `CommandDiscard` ends the rest of the input without an event, or only its
 * subshell inside a pipeline (ADR 0057). A command learns whether its standard output goes to the terminal (neither
 * piped nor redirected to a file) and how wide the terminal is; only then can it clear the
 * screen, which gives a "clear-screen" event.
 *
 * Throws a RangeError if the terminal's width is not a whole number from 1 on or if a command
 * returns an exit status outside 0 to 255, and an Error if the session's host is not part of
 * the world.
 */
export function runScript(run: ScriptRun): ScriptResult {
  const columns = run.terminal.columns;
  if (!Number.isSafeInteger(columns) || columns < 1) {
    throw new RangeError(`the terminal must be at least 1 column wide, got ${String(columns)}`);
  }
  run.clock.advance(TIME_PER_INPUT);
  const runner = new Runner(run.commands, run.clock, run.terminal);
  let state: ShellState = { world: run.world, session: run.session };
  try {
    for (const list of run.script.lists) {
      state = runner.runAndOrList(state, list);
    }
  } catch (failure) {
    if (failure instanceof Discard) {
      // `reader_loop` keeps a non-zero status, for example 130 after a signal.
      const before = failure.state.session.exitStatus;
      state = withExitStatus(failure.state, before === 0 ? DISCARD_STATUS : before);
    } else if (failure instanceof Abort) {
      runner.events.push(failure.event);
      state = withExitStatus(runner.lastState ?? state, ABORT_STATUS);
    } else {
      throw failure;
    }
  }
  return { world: state.world, session: state.session, events: runner.events };
}

function withExitStatus(state: ShellState, exitStatus: number): ShellState {
  return { world: state.world, session: { ...state.session, exitStatus } };
}

/** Where a command writes its output. */
interface Output {
  /** Whether the output goes to the terminal; else it goes to the next command of a pipeline. */
  readonly terminal: boolean;
  write(stream: OutputStream, text: string): void;
}

/** The output of a command inside a pipeline, merged into chunks of consecutive output. */
class OutputBuffer implements Output {
  readonly terminal = false;
  readonly events: { stream: OutputStream; text: string }[] = [];

  write(stream: OutputStream, text: string): void {
    if (text === "") {
      return;
    }
    const last = this.events.at(-1);
    if (last?.stream === stream) {
      last.text += text;
    } else {
      this.events.push({ stream, text });
    }
  }

  /** All text written to `stream`, in order. */
  text(stream: OutputStream): string {
    return this.events
      .filter((event) => event.stream === stream)
      .map((event) => event.text)
      .join("");
  }
}

/** The streams a redirection can connect to a file. */
type RedirectedStream = "stdin" | OutputStream;

/**
 * The result of the redirections of one command: all opened, one failed (bash's message is
 * written), or one the game does not simulate. `world` holds the files opened until then.
 */
type RedirectionResult =
  | { readonly kind: "opened" | "failed"; readonly world: World }
  | {
      readonly kind: "unsupported";
      readonly world: World;
      readonly feature: UnsupportedExecution;
      readonly start: number;
    };

/** The result of opening the target of one redirection. */
type OpenResult =
  | { readonly kind: "opened"; readonly world: World }
  | { readonly kind: "failed"; readonly error: WriteError };

/**
 * The stream that `redirection` connects: file descriptor 0 for `<`, 1 for `>` and `>>`, or the
 * one written before the operator. Other descriptors and reversed directions are unsupported.
 */
function redirectedStream(
  redirection: Redirection,
): RedirectedStream | { readonly feature: UnsupportedExecution; readonly start: number } {
  const input = redirection.operator === "<";
  const fd = redirection.fd === undefined ? (input ? 0 : 1) : Number(redirection.fd);
  const start = redirection.start;
  switch (fd) {
    case 0:
      return input ? "stdin" : { feature: "reversed-redirection", start };
    case 1:
      return input ? { feature: "reversed-redirection", start } : "stdout";
    case 2:
      return input ? { feature: "reversed-redirection", start } : "stderr";
    default:
      return { feature: "file-descriptor", start };
  }
}

/** Where the output to `/dev/null` goes: nowhere. */
const DISCARDED = "discarded";

/** Standard input as the redirections leave it: given, or a file that `<` opened. */
type RedirectedInput = StandardInput | ({ readonly kind: "file" } & OpenFile);

/**
 * The standard streams of one command after its redirections. A file opened with `<` is read
 * only when the command starts, so it sees what later redirections did to it (`< f > f` reads
 * the emptied file). Output to the terminal or the pipe goes on at once; output to a file is
 * kept in order and added to the files by `flush`, because the command works on its own copy of
 * the world while it runs.
 */
class CommandStreams {
  private readonly files = new Map<OutputStream, OutputFile | typeof DISCARDED>();
  private readonly pending: { file: OpenFile; text: string }[] = [];

  constructor(
    private input: RedirectedInput,
    private readonly output: Output,
  ) {}

  /** Reads standard input from `input` from now on. */
  readFrom(input: RedirectedInput): void {
    this.input = input;
  }

  /** Sends the output of `stream` to `file` from now on, or throws it away. */
  redirect(stream: OutputStream, file: OutputFile | typeof DISCARDED): void {
    this.files.set(stream, file);
  }

  /** The file that standard output goes to; `undefined` for the terminal, a pipe or `/dev/null`. */
  stdoutFile(): OutputFile | undefined {
    const file = this.files.get("stdout");
    return file === DISCARDED ? undefined : file;
  }

  /** Whether standard output goes to the terminal: not redirected to a file and not piped. */
  stdoutIsTerminal(): boolean {
    return this.output.terminal && !this.files.has("stdout");
  }

  /** The standard input for the command; a file opened with `<` is read from `world` now. */
  stdin(world: World): StandardInput {
    const input = this.input;
    switch (input.kind) {
      case "terminal":
      case "text":
      case "directory":
        return input;
      case "file": {
        const file: OpenFile = { host: input.host, path: input.path };
        return { kind: "text", text: readOpenFile(world, input.host, input.path), file };
      }
    }
  }

  write(stream: OutputStream, text: string): void {
    const file = this.files.get(stream);
    if (file === undefined) {
      this.output.write(stream, text);
      return;
    }
    if (text === "" || file === DISCARDED) {
      return;
    }
    const last = this.pending.at(-1);
    // Two redirections to the same file (`> f 2>> f`) share one chunk while they take turns.
    if (last?.file.host === file.host && last.file.path === file.path) {
      last.text += text;
    } else {
      this.pending.push({ file, text });
    }
  }

  /** Adds the output kept for files to them in `world`, in the order it was written. */
  flush(world: World, clock: Clock): World {
    let current = world;
    for (const { file, text } of this.pending) {
      current = writeToOpenFile(current, file.host, file.path, text, clock);
    }
    this.pending.length = 0;
    return current;
  }
}

class Runner {
  readonly events: ShellEvent[] = [];

  /**
   * The state the current command started with. After an abort it is the result of the input,
   * so the world changes of the commands that already ran in a pipeline stay.
   */
  lastState: ShellState | undefined;

  constructor(
    private readonly commands: CommandLookup,
    private readonly clock: Clock,
    private readonly terminal: Terminal,
  ) {}

  runAndOrList(state: ShellState, list: AndOrList): ShellState {
    let current = this.runPipeline(state, list.first);
    for (const part of list.rest) {
      const succeeded = current.session.exitStatus === 0;
      if (part.operator === "&&" ? succeeded : !succeeded) {
        current = this.runPipeline(current, part.pipeline);
      }
    }
    return current;
  }

  private runPipeline(state: ShellState, pipeline: Pipeline): ShellState {
    const [only, ...more] = pipeline.commands;
    if (only !== undefined && more.length === 0) {
      return this.runCommand(state, only, TERMINAL, this.terminalOutput());
    }
    let world = state.world;
    let stdin: StandardInput = TERMINAL;
    let exitStatus = 0;
    pipeline.commands.forEach((command, index) => {
      const isLast = index === pipeline.commands.length - 1;
      const buffer = new OutputBuffer();
      const output = isLast ? this.terminalOutput() : buffer;
      // Each command of the pipeline runs in a subshell of the shell's session.
      let result: ShellState;
      try {
        result = this.runCommand({ world, session: state.session }, command, stdin, output);
      } catch (failure) {
        if (!(failure instanceof Discard)) {
          throw failure;
        }
        result = withExitStatus(failure.state, DISCARD_STATUS);
      } finally {
        // Also when the input stops, the standard error written before goes to the terminal.
        for (const event of buffer.events) {
          if (event.stream === "stderr") {
            this.write("stderr", event.text);
          }
        }
      }
      world = result.world;
      exitStatus = result.session.exitStatus;
      stdin = { kind: "text", text: buffer.text("stdout") };
    });
    return { world, session: { ...state.session, exitStatus } };
  }

  /** An output that writes straight to the terminal events. */
  private terminalOutput(): Output {
    return {
      terminal: true,
      write: (stream, text) => {
        this.write(stream, text);
      },
    };
  }

  /** The terminal for a command whose standard output goes to it. */
  private commandTerminal(): CommandTerminal {
    return {
      columns: this.terminal.columns,
      clearScreen: (clearsScrollback) => {
        this.events.push({ kind: "clear-screen", clearsScrollback });
      },
      showGameOutput: (output) => {
        this.events.push({ kind: "game-output", output });
      },
      runFullScreen: (program) => {
        this.events.push({ kind: "full-screen", program });
      },
    };
  }

  private write(stream: OutputStream, text: string): void {
    if (text === "") {
      return;
    }
    const last = this.events.at(-1);
    if (last?.kind === "output" && last.stream === stream) {
      this.events[this.events.length - 1] = { ...last, text: last.text + text };
    } else {
      this.events.push({ kind: "output", stream, text });
    }
  }

  private runCommand(
    state: ShellState,
    command: SimpleCommand,
    stdin: StandardInput,
    output: Output,
  ): ShellState {
    this.lastState = state;
    const expanded = expandWords(state.world, state.session, command.words);
    if (!expanded.ok) {
      throw unsupported(expanded.error.feature, expanded.error.start);
    }
    const [name, ...args] = expanded.fields;
    if (name?.includes("/") === true) {
      throw unsupported("command-path", command.words[0]?.start ?? command.start);
    }
    const assigned = this.assign(state.world, state.session, command.assignments);
    // The command finds the variables assigned before its name in its environment.
    const commandSession = name === undefined ? assigned : exportAll(assigned, command.assignments);
    const streams = new CommandStreams(stdin, output);
    const redirected = this.redirect(state.world, commandSession, command.redirections, streams);
    const opened = redirected.world;
    if (redirected.kind === "unsupported") {
      // The files opened before the stop stay, like every other change before a stop. Without a
      // command name that includes the assignments, which are made before the redirections.
      const session = name === undefined ? commandSession : state.session;
      this.lastState = { world: opened, session };
      throw unsupported(redirected.feature, redirected.start);
    }
    if (name === undefined) {
      // Without a command name the assignments stay, even after a failed redirection.
      const exitStatus = redirected.kind === "opened" ? 0 : REDIRECTION_FAILED;
      const world = streams.flush(opened, this.clock);
      return { world, session: { ...commandSession, exitStatus } };
    }
    if (redirected.kind === "failed") {
      const world = streams.flush(opened, this.clock);
      return withExitStatus({ world, session: state.session }, REDIRECTION_FAILED);
    }
    const implementation = this.commands(name);
    if (implementation === undefined && KNOWN_COMMANDS.has(name)) {
      const world = streams.flush(opened, this.clock);
      this.lastState = { world, session: state.session };
      throw new Abort({ kind: "notice", command: name, notice: { key: "command-not-simulated" } });
    }
    if (implementation === undefined) {
      streams.write("stderr", `bash: ${name}: command not found\n`);
      const world = streams.flush(opened, this.clock);
      return withExitStatus({ world, session: state.session }, COMMAND_NOT_FOUND);
    }
    // What the command may still write (ADR 0172).
    let remaining = MAX_TEXT_LENGTH;
    const write = (stream: OutputStream, text: string) => {
      remaining -= text.length;
      if (remaining < 0) {
        throw new OutputLimit();
      }
      streams.write(stream, text);
    };
    const shared = {
      terminal: streams.stdoutIsTerminal() ? this.commandTerminal() : undefined,
      stdoutFile: streams.stdoutFile(),
      clock: this.clock,
      stdout: (text: string) => {
        write("stdout", text);
      },
      stderr: (text: string) => {
        write("stderr", text);
      },
      runCommand: (child: ChildCommand, options?: ChildOptions): ChildResult =>
        this.runChild(shared, child, options?.inShell === true),
      isCommand: (candidate: string) =>
        this.commands(candidate) !== undefined || KNOWN_COMMANDS.has(candidate),
    };
    let result: CommandResult;
    try {
      result = implementation({
        ...shared,
        world: opened,
        session: commandSession,
        name,
        args,
        stdin: streams.stdin(opened),
      });
    } catch (failure) {
      if (!(failure instanceof OutputLimit)) {
        throw failure;
      }
      // Like a stop: the output before it stays, also in files, but the command's changes are
      // lost, because it never returned them.
      result = { stop: { key: "large-output-not-simulated" } };
    }
    if ("stop" in result) {
      // Like after an unsupported redirection: the files opened before the stop stay, and so do
      // the changes the command made before it.
      const world = streams.flush(result.world ?? opened, this.clock);
      this.lastState = { world, session: state.session };
      throw new Abort({ kind: "notice", command: result.command ?? name, notice: result.stop });
    }
    if ("discard" in result) {
      const changed = result.session ?? commandSession;
      const session = restoreVariables(changed, state.session, command.assignments);
      const world = streams.flush(opened, this.clock);
      throw new Discard({ world, session: { ...session, exitStatus: state.session.exitStatus } });
    }
    checkExitStatus(name, result.exitStatus);
    const session = restoreVariables(
      result.session ?? commandSession,
      state.session,
      command.assignments,
    );
    return {
      world: streams.flush(result.world ?? opened, this.clock),
      session: { ...session, exitStatus: result.exitStatus },
    };
  }

  /** Runs a child of the command with the streams `shared` (`CommandContext.runCommand`). */
  private runChild(shared: SharedContext, child: ChildCommand, inShell: boolean): ChildResult {
    const { name, session } = child;
    if (!inShell && SHELL_ONLY_BUILTINS.has(name)) {
      return { kind: "not-found" };
    }
    const implementation = this.commands(name);
    // A path such as `/bin/ls` needs executable files, which the game does not have.
    if (implementation === undefined && (KNOWN_COMMANDS.has(name) || name.includes("/"))) {
      const stop: CommandStop = { stop: { key: "command-not-simulated" }, command: name };
      return { kind: "stop", stop: { ...stop, world: child.world } };
    }
    if (implementation === undefined) {
      return { kind: "not-found" };
    }
    const result = implementation({ ...shared, ...child });
    if ("stop" in result) {
      const command = result.command ?? name;
      return { kind: "stop", stop: { ...result, command, world: result.world ?? child.world } };
    }
    if ("discard" in result) {
      const changed = inShell ? (result.session ?? session) : session;
      return { kind: "exit", exitStatus: DISCARD_STATUS, world: child.world, session: changed };
    }
    const { exitStatus } = result;
    checkExitStatus(name, exitStatus);
    return {
      kind: "exit",
      exitStatus,
      world: result.world ?? child.world,
      session: inShell ? (result.session ?? session) : session,
    };
  }

  /** Applies `assignments` from left to right; each one sees the variables set before it. */
  private assign(world: World, session: Session, assignments: readonly Assignment[]): Session {
    let current = session;
    for (const assignment of assignments) {
      const expanded = expandAssignment(world, current, assignment);
      if (!expanded.ok) {
        throw unsupported(expanded.error.feature, expanded.error.start);
      }
      const previous = assignment.append ? (current.variables.get(assignment.name) ?? "") : "";
      if (previous.length + expanded.value.length > MAX_TEXT_LENGTH) {
        throw unsupported("large-text", assignment.start);
      }
      current = setVariable(current, assignment.name, previous + expanded.value);
    }
    return current;
  }

  /**
   * Performs `redirections` from left to right for a command with `session`. Stops at the first
   * redirection that fails, after writing bash's message to the standard error as redirected so
   * far, or at the first one the game does not simulate.
   */
  private redirect(
    world: World,
    session: Session,
    redirections: readonly Redirection[],
    streams: CommandStreams,
  ): RedirectionResult {
    let current = world;
    for (const redirection of redirections) {
      const stream = redirectedStream(redirection);
      if (typeof stream !== "string") {
        return { kind: "unsupported", world: current, ...stream };
      }
      const target = expandWords(current, session, [redirection.target]);
      if (!target.ok) {
        const { feature, start } = target.error;
        return { kind: "unsupported", world: current, feature, start };
      }
      const [path, ...more] = target.fields;
      if (path === undefined || more.length > 0) {
        streams.write("stderr", `bash: ${redirection.target.raw}: ambiguous redirect\n`);
        return { kind: "failed", world: current };
      }
      const opened = this.open(current, session, path, stream, redirection, streams);
      if (opened.kind === "failed") {
        streams.write("stderr", `bash: ${path}: ${ERROR_MESSAGES[opened.error]}\n`);
        return { kind: "failed", world: current };
      }
      current = opened.world;
    }
    return { kind: "opened", world: current };
  }

  /** Opens `path` for one redirection and connects it to `stream`. */
  private open(
    world: World,
    session: Session,
    path: string,
    stream: RedirectedStream,
    redirection: Redirection,
    streams: CommandStreams,
  ): OpenResult {
    if (stream === "stdin") {
      const read = openForReading(world, session, path);
      if (!read.ok) {
        return { kind: "failed", error: read.error };
      }
      const opened = read.opened;
      streams.readFrom(
        opened.kind === "file" ? { kind: "file", host: session.host, path: opened.path } : opened,
      );
      return { kind: "opened", world };
    }
    const mode = redirection.operator === ">>" ? "append" : "truncate";
    const written = writeFile(world, session, { path, text: "", mode }, this.clock);
    if (!written.ok) {
      return { kind: "failed", error: written.error };
    }
    streams.redirect(
      stream,
      written.isDevice
        ? DISCARDED
        : { host: session.host, path: written.path, append: mode === "append" },
    );
    return { kind: "opened", world: written.world };
  }
}

/** Gives the variables that `assignments` set the export attribute. */
function exportAll(session: Session, assignments: readonly Assignment[]): Session {
  return assignments.reduce((current, { name }) => setExported(current, name, true), session);
}

/**
 * Gives the variables that the assignments before a command set back their earlier values and
 * export attributes.
 */
function restoreVariables(
  session: Session,
  before: Session,
  assignments: readonly Assignment[],
): Session {
  let current = session;
  for (const name of new Set(assignments.map((assignment) => assignment.name))) {
    current = setVariable(current, name, before.variables.get(name));
    current = setExported(current, name, before.exported.has(name));
  }
  return current;
}

function checkExitStatus(name: string, exitStatus: number): void {
  if (!Number.isInteger(exitStatus) || exitStatus < 0 || exitStatus > 255) {
    throw new RangeError(
      `command "${name}" returned the exit status ${String(exitStatus)}, not 0 to 255`,
    );
  }
}
