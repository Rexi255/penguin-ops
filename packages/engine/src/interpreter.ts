// Interpreter of the shell, execution part (ADR 0007, ADR 0047): runs the syntax tree of the
// parser like bash. And-or lists run in order, `&&` and `||` look at the exit status of the
// previous pipeline, and the commands of a pipeline run one after the other with the output of
// one as the input of the next. Assignments set shell variables or, before a command name, only
// the variables that command sees. Redirections (ADR 0049) open their files from left to right
// before the command runs; the output for a file is added to it after the command. A command
// can stop the input with a game notice when the player uses something it does not simulate
// (ADR 0052).

import type { EditorRequest, EditorSession } from "./editor";
import type { PagerFile } from "./pager";
import type { Clock, GameClock } from "./clock";
import {
  expandArithmetic,
  expandAssignment,
  expandPattern,
  expandText,
  expandWords,
  type ExpansionError,
  type ExpansionState,
  type Substitution,
  type UnsupportedParameter,
} from "./expand";
import type { FileNode } from "./fs-node";
import { openForReading } from "./fs-read";
import { writeFile, type WriteError } from "./fs-write";
import { matchesPattern } from "./glob";
import { EMPTY_HISTORY } from "./history";
import { KNOWN_COMMANDS } from "./known-commands";
import type { UnsupportedFeature } from "./lexer";
import { MAX_TEXT_LENGTH } from "./limits";
import {
  type AndOrList,
  type ArithmeticForCommand,
  type Assignment,
  type CaseCommand,
  type Command,
  type CompoundCommand,
  type Expression,
  parse,
  type ParseOptions,
  type ParseResult,
  type Pipeline,
  type Redirection,
  type Script,
  type SimpleCommand,
  type UnsupportedSyntax,
  VARIABLE_NAME,
  type Word,
} from "./parser";
import { programAt, type ProgramSearch, searchPath, isAdminProgram } from "./programs";
import {
  assignVariable,
  DEFAULT_IFS,
  environmentOf,
  readonlyMessage,
  restoreLocals,
  type Session,
  setExported,
  setVariable,
  type ShellFunction,
} from "./session";
import {
  INTERACTIVE_SOURCE,
  lineAt,
  messagePrefix,
  type ShellSource,
  syntaxErrorMessage,
} from "./shell-source";
import {
  Capture,
  CommandStreams,
  DISCARDED,
  type Input,
  inputOf,
  type Output,
  textInput,
} from "./streams";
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
  | {
      readonly kind: "terminal";
      /**
       * Waits until the player types a line, and returns it without its line break, or `undefined`
       * after Ctrl+D (ADR 0187). A `hidden` line, such as a password, does not show. Missing if
       * nobody can type, as when a reference solution is checked.
       */
      readonly readLine?: (options?: { readonly hidden: boolean }) => string | undefined;
      /**
       * Shows the editor of `nano` and waits until it needs the command: to save, or to close the
       * file (ADR 0195). Missing where `readLine` is.
       */
      readonly edit?: (session: EditorSession) => EditorRequest;
    }
  /**
   * Text from the previous command of a pipeline, or the content of a file (`< file`) at the
   * time the command starts. `file` names that file; commands that refuse to read their own
   * output file (`cat < f >> f`) compare it with `CommandContext.stdoutFile` (ADR 0058).
   */
  | {
      readonly kind: "text";
      readonly text: string;
      readonly file?: OpenFile;
      /**
       * Takes only the start of the text, as long as `measure` says for the text that is left, and
       * leaves the rest to the next command of a loop or a script. Missing if no other command
       * reads the text.
       */
      readonly consume?: (measure: (rest: string) => number) => string;
    }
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
  /** The shell that runs the command, for its builtins and for `bash` (ADR 0187). */
  readonly shell: ShellAccess;
}

/** What the builtins of the shell can do with it. */
export interface ShellAccess {
  /** How many loops of the shell the command is in, for `break` and `continue`. */
  readonly loops: number;
  /** Whether the command is in a function or in a file that `source` runs, for `return`. */
  readonly canReturn: boolean;
  /**
   * Whether the command may put a new interactive shell in the place of the current one: it is
   * a whole command that the player typed, and its input and output are the terminal.
   */
  readonly canStartShell: boolean;
  /**
   * Runs the commands in `text` in the shell itself, for `eval` and `source`. `file` is the file
   * that `source` runs, in which `return` works.
   */
  readonly runText: (text: string, state: ExpansionState, file?: string) => ExpansionState;
  /** Runs `script` in a new shell that is not interactive, like `bash FILE`. */
  readonly runScript: (script: ShellScript, state: ExpansionState) => CommandExit;
}

/** The commands for a new shell, and how it is called. */
export interface ShellScript {
  readonly text: string;
  readonly style: "bash" | "dash";
  /** What `$0` expands to and what starts the messages. */
  readonly name: string;
  /** What starts the messages about syntax errors, such as `bash: -c`; the name by default. */
  readonly syntaxName?: string;
  readonly args: readonly string[];
  /** Whether the commands came from standard input, which is empty for them then. */
  readonly isInput?: boolean;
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
  readonly inShell?: boolean;
  /**
   * Lets the child put a new interactive shell in the place of the current one if the command
   * itself may do that (`ShellAccess.canStartShell`): `su` and `sudo` start `bash` so. The new
   * shell is `ChildResult.session` then, with a `parent`.
   */
  readonly startsShell?: boolean;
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
 * The command would start an interactive shell that the game cannot start there (ADR 0188): it only
 * has bash, and only for a command that is the whole input. `shell` is the shell's path.
 */
export interface ShellNotSimulated {
  readonly key: "shell-not-simulated";
  readonly shell: string;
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
/** `exit` in the login shell of the terminal, after which there would be no shell any more. */
export interface LastShellNotSimulated {
  readonly key: "last-shell-not-simulated";
}

export interface GameOutputNotSimulated {
  readonly key: "game-output-not-simulated";
}

/** The editor `nano` whose standard output goes to a pipe or a file (ADR 0195). */
export interface ScreenOutputNotSimulated {
  readonly key: "screen-output-not-simulated";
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
  | ShellNotSimulated
  | LargeOutputNotSimulated
  | OptionNotSimulated
  | VariableNotSimulated
  | InvalidUtf8NotSimulated
  | LastShellNotSimulated
  | TerminalInputNotSimulated
  | GameOutputNotSimulated
  | ScreenOutputNotSimulated;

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

/**
 * A builtin that leaves the commands around it (ADR 0187): `break` and `continue` leave or repeat
 * the loop `count` levels up, `return` ends the function or the file of `source`, and `exit` the
 * shell or subshell.
 */
export interface CommandJump {
  readonly jump:
    | { readonly kind: "break" | "continue"; readonly count: number }
    | { readonly kind: "return" | "exit"; readonly exitStatus: number };
}

/** What a command returns. */
export type CommandResult = CommandExit | CommandStop | CommandDiscard | CommandJump;

/** A simulated command. `defineCommand` builds commands with an option table on this. */
export type ShellCommand = (context: CommandContext) => CommandResult;

/** Finds the command for a command name, or `undefined` if there is none. */
export type CommandLookup = (name: string) => ShellCommand | undefined;

/** Shell features the interpreter does not simulate yet. */
export type UnsupportedExecution =
  | UnsupportedParameter
  /** Expanded words or a variable's value longer than `MAX_TEXT_LENGTH` (ADR 0172). */
  | "large-text"
  /** A pattern in `${…}` that takes too long, such as `${x//*a*b/}` for a long `x` (ADR 0191). */
  | "complex-pattern"
  /** A redirection of a file descriptor other than 0, 1 and 2, such as `3> file`. */
  | "file-descriptor"
  /** Output redirection of standard input (`0> file`), or input redirection of `1<` or `2<`. */
  | "reversed-redirection"
  /** An array element in an arithmetic expression, such as `$((a[0]))`. */
  | "array-element"
  /** Commands after one that started a new interactive shell, such as `bash; ls`. */
  | "input-after-new-shell";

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
  /**
   * The commands of a script, `eval` or `source` use bash syntax that the game does not simulate
   * yet (ADR 0045). `start` is the offset in the text of these commands.
   */
  | {
      readonly kind: "syntax-unsupported";
      readonly feature: UnsupportedFeature | UnsupportedSyntax;
      readonly start: number;
    }
  /** The player typed `input` for a running command; a `hidden` line must not show. */
  | { readonly kind: "typed"; readonly input: TypedLine; readonly hidden: boolean }
  /** A command started a full-screen program (`CommandTerminal.runFullScreen`). */
  | { readonly kind: "full-screen"; readonly program: FullScreenProgram };

/**
 * What the player gives a running command: a line with Enter, Ctrl+D, or what the editor of `nano`
 * asks the command for (ADR 0195).
 */
export type TypedInput =
  | { readonly kind: "line"; readonly text: string }
  | { readonly kind: "end" }
  | { readonly kind: "editor"; readonly request: EditorRequest };

/** What the player types on a line of the terminal. */
type TypedLine = Exclude<TypedInput, { readonly kind: "editor" }>;

/** What a command waits for: a line, which must not show if `hidden`, or the editor of `nano`. */
export type WaitingFor =
  | { readonly kind: "line"; readonly hidden: boolean }
  | { readonly kind: "editor"; readonly session: EditorSession };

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
  /**
   * What the player typed so far for the commands that read from the terminal (ADR 0187). When a
   * command needs more, the result is `waiting`, and the caller runs the same input again from
   * the same state with one more entry; the clock moves only in the first run. Missing if nobody
   * can type: a command that reads from the terminal then stops with a notice.
   */
  readonly typed?: readonly TypedInput[];
}

/** The state after an input: the changed world and session, and what the terminal shows. */
export interface ScriptResult {
  readonly world: World;
  /** The session after the input; its `exitStatus` is what `$?` expands to next. */
  readonly session: Session;
  readonly events: readonly ShellEvent[];
  /**
   * A command waits for the player to type (`ScriptRun.typed`). The world and the session are the
   * ones that Ctrl+C leaves behind.
   */
  readonly waiting?: WaitingFor;
}

/** How far the game clock moves for each input the player runs: one second, in milliseconds. */
export const TIME_PER_INPUT = 1000;

/** The exit status of a command that bash cannot find. */
const COMMAND_NOT_FOUND = 127;

/** The exit status bash returns when an expansion error stops an input. */
const ABORT_STATUS = 1;

/** The exit status of a file that cannot be run. */
const COMMAND_NOT_EXECUTABLE = 126;

/** The exit status after Ctrl+C. */
const INTERRUPTED = 130;

/** The exit status of a shell after a syntax error. */
const SYNTAX_ERROR_STATUS = 2;

/** How many commands and rounds of loops one input may run before the game calls it endless. */
export const MAX_STEPS = 10_000;

/** How deep functions, scripts and substitutions may call each other. */
const MAX_DEPTH = 100;

/** How much text all commands of one input may write together. */
const MAX_INPUT_OUTPUT = 4 * MAX_TEXT_LENGTH;

/**
 * Commands that write each line as soon as they read it, so that their answer to a typed line
 * shows before the next one.
 */
const LINE_COMMANDS: ReadonlySet<string> = new Set(
  "awk base64 bc cat cut egrep factor fgrep grep nl numfmt rev sed tee tr".split(" "),
);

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
 * with the exit status the shell had before it; a script goes on with `scriptStatus`.
 */
class Discard extends Error {
  constructor(
    readonly state: ShellState,
    readonly scriptStatus = DISCARD_STATUS,
  ) {
    super("discarded");
  }
}

/** A command needs something that the player has not typed yet. */
class Waiting extends Error {
  constructor(readonly waitsFor: WaitingFor) {
    super("waiting for the player");
  }
}

/** Leaves the commands around a `CommandJump`; `state` is the state after the builtin. */
class Jump extends Error {
  constructor(
    readonly jump: CommandJump["jump"],
    readonly state: ShellState,
  ) {
    super(`jump: ${jump.kind}`);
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

/** A warning of bash about the command that contains the offset `start`. */
interface ParseWarning {
  readonly start: number;
  readonly text: string;
}

/**
 * Parses the whole text of a script. Nothing follows it, so its end also ends a here-document
 * without its last line: bash only warns about that, and dash says nothing.
 */
function parseWholeText(
  source: ShellSource,
  options: ParseOptions,
): { readonly parsed: ParseResult; readonly warnings: ParseWarning[] } {
  const warnings: ParseWarning[] = [];
  let { text } = source;
  for (;;) {
    const parsed = parse(text, options);
    const error = !parsed.ok && parsed.error.kind === "incomplete" ? parsed.error : undefined;
    // No line equals a delimiter with a line break.
    if (error?.hereDocument === undefined || error.hereDocument.delimiter.includes("\n")) {
      return { parsed, warnings };
    }
    const { delimiter, lineBreak } = error.hereDocument;
    if (source.style !== "dash") {
      const prefix = messagePrefix(source, source.text.replace(/\n$/u, "").length);
      const line = String(lineAt(source, lineBreak));
      warnings.push({
        start: error.start,
        text:
          `${prefix}warning: here-document at line ${line} delimited by end-of-file ` +
          `(wanted \`${delimiter}')\n`,
      });
    }
    text += `${text.endsWith("\n") ? "" : "\n"}${delimiter}\n`;
  }
}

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
 * - A name is a function, a builtin or a program in `PATH`, in this order; with a `/` it is the
 *   path of a program. An executable file runs as a script in a new shell, which sees only the
 *   exported variables. An unknown command writes `bash: NAME: command not found` (after its
 *   redirections) and has exit status 127.
 * - Compound commands run in the shell itself, and `( … )`, `$(…)` and scripts in a shell of
 *   their own whose changes to the session are lost. Redirections of a compound command hold for
 *   all commands in it, which also share its standard input (ADR 0187).
 *
 * Expansion errors, redirections of file descriptors other than 0, 1 and 2 and reversed
 * redirections (`0>`, `1<`) stop the rest of the input with an "unsupported" event and exit
 * status 1. So does an input that runs more than `MAX_STEPS` commands, with the notice
 * `endless-command-not-simulated`. A command that returns a `CommandStop` stops it the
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
  if ((run.typed ?? []).length === 0) {
    run.clock.advance(TIME_PER_INPUT);
  }
  const runner = new Runner(run);
  let state: ShellState = { world: run.world, session: run.session };
  let waiting: WaitingFor | undefined;
  try {
    state = runner.runInput(state, run.script);
  } catch (failure) {
    if (failure instanceof Discard) {
      // `reader_loop` keeps a non-zero status, for example 130 after a signal.
      const before = failure.state.session.exitStatus;
      state = withExitStatus(failure.state, before === 0 ? DISCARD_STATUS : before);
    } else if (failure instanceof Abort) {
      runner.events.push(failure.event);
      state = withExitStatus(runner.lastState ?? state, ABORT_STATUS);
    } else if (failure instanceof Waiting) {
      waiting = failure.waitsFor;
      state = withExitStatus(runner.lastState ?? state, INTERRUPTED);
    } else if (failure instanceof Jump) {
      state = runner.leaveShell(failure);
    } else {
      throw failure;
    }
  }
  const { world, session } = state;
  return { world, session, events: runner.events, ...(waiting === undefined ? {} : { waiting }) };
}

function withExitStatus(state: ShellState, exitStatus: number): ShellState {
  return { world: state.world, session: { ...state.session, exitStatus } };
}

/** A command that the shell found: a builtin or program, with its name and arguments. */
interface FoundCommand {
  readonly kind: "command";
  readonly run: ShellCommand;
  readonly name: string;
  readonly args: readonly string[];
}

/** What a command name stands for, without functions. */
type Resolution =
  | FoundCommand
  | { readonly kind: "not-found" }
  /** A command that the game does not simulate. */
  | { readonly kind: "not-simulated"; readonly name: string }
  /** A path that cannot be run, with the message after `bash: PATH: `. */
  | { readonly kind: "error"; readonly message: string; readonly exitStatus: number };

/** What the commands of a list share: their streams and the place in the shell they are in. */
interface Scope {
  readonly input: Input;
  readonly output: Output;
  /** The text the commands come from. */
  readonly source: ShellSource;
  /** How many loops of the shell are around the commands. */
  readonly loops: number;
  readonly canReturn: boolean;
  /** Whether the commands are not part of a subshell, function or compound command. */
  readonly isTopLevel: boolean;
}

/** The text that goes to a stream, merged into chunks of the same stream. */
interface Chunk {
  readonly stream: OutputStream;
  readonly text: string;
}

/**
 * The output of a command that may read from the terminal. While nobody typed, it is held back:
 * if the command then needs the whole input, it runs again with the typed text, and only what is
 * new shows.
 */
class Attempt {
  readonly chunks: Chunk[] = [];
  private pending: (() => void)[] = [];

  constructor(private isDirect: boolean) {}

  write(stream: OutputStream, text: string, emit: () => void): void {
    const last = this.chunks.at(-1);
    if (last?.stream === stream) {
      this.chunks[this.chunks.length - 1] = { stream, text: last.text + text };
    } else {
      this.chunks.push({ stream, text });
    }
    this.do(emit);
  }

  /** Does `action` now, or when the output is released. */
  do(action: () => void): void {
    if (this.isDirect) {
      action();
    } else {
      this.pending.push(action);
    }
  }

  /** Shows the output held back; what follows shows at once. */
  release(): void {
    this.isDirect = true;
    const pending = this.pending;
    this.pending = [];
    for (const action of pending) {
      action();
    }
  }
}

/** What `after` adds to `before`, or `undefined` if it does not start with it. */
function addedOutput(before: readonly Chunk[], after: readonly Chunk[]): Chunk[] | undefined {
  const added = [...after];
  for (const chunk of before) {
    const next = added.shift();
    if (next?.stream !== chunk.stream || !next.text.startsWith(chunk.text)) {
      return undefined;
    }
    const text = next.text.slice(chunk.text.length);
    if (text !== "") {
      added.unshift({ stream: next.stream, text });
    }
  }
  return added;
}

/** The streams a redirection can connect to a file. */
type RedirectedStream = "stdin" | OutputStream;

/**
 * The result of the redirections of one command: all opened, one failed (bash's message is
 * written), or one the game does not simulate. `state` holds the files opened until then.
 */
type RedirectionResult =
  | { readonly kind: "opened" | "failed"; readonly state: ShellState }
  | {
      readonly kind: "unsupported";
      readonly state: ShellState;
      readonly feature: UnsupportedExecution;
      readonly start: number;
    };

/** The result of performing one redirection. */
type OpenResult =
  | { readonly kind: "opened"; readonly state: ShellState }
  /** `message` comes after `bash: `. */
  | { readonly kind: "failed"; readonly message: string }
  /** `start` is where the feature starts, if that is not the redirection. */
  | {
      readonly kind: "unsupported";
      readonly feature: UnsupportedExecution;
      readonly start?: number;
    };

/** Whether `redirection` connects an input; the others connect an output. */
function isInput(redirection: Redirection): boolean {
  switch (redirection.operator) {
    case "<":
    case "<<":
    case "<<<":
    case "<&":
      return true;
    case ">":
    case ">>":
    case ">&":
    case "&>":
    case "&>>":
      return false;
  }
}

/**
 * The stream that `redirection` connects: file descriptor 0 for `<`, 1 for `>` and `>>`, or the
 * one written before the operator. Other descriptors and reversed directions are unsupported.
 */
function redirectedStream(
  redirection: Redirection,
): RedirectedStream | { readonly feature: UnsupportedExecution; readonly start: number } {
  const input = isInput(redirection);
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

class Runner {
  readonly events: ShellEvent[] = [];

  /**
   * The state the current command started with. After an abort it is the result of the input,
   * so the world changes of the commands that already ran in a pipeline stay.
   */
  lastState: ShellState | undefined;

  private readonly commands: CommandLookup;
  private readonly clock: Clock;
  /** What the player typed that no command read yet; `undefined` if nobody can type. */
  private readonly typed: TypedInput[] | undefined;
  /** The commands that are running and may hold output back, the outermost first. */
  private readonly attempts: Attempt[] = [];
  private readonly terminal: Output;
  /** How many events were there when a command last waited: they are on the screen already. */
  private shownEvents = 0;
  private steps = 0;
  private depth = 0;
  private written = 0;
  /** The exit status of the last `$(…)` of the current command. */
  private substitutionStatus: number | undefined;

  constructor(run: ScriptRun) {
    this.commands = run.commands;
    this.clock = run.clock;
    this.typed = run.typed === undefined ? undefined : [...run.typed];
    const terminal: CommandTerminal = {
      columns: run.terminal.columns,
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
    this.terminal = {
      write: (stream, text) => {
        this.write(stream, text);
      },
      terminal: () => terminal,
      file: () => undefined,
      flush: (world) => world,
    };
  }

  /** Runs the player's input in the interactive shell. */
  runInput(state: ShellState, script: Script): ShellState {
    return this.runLists(state, script, {
      input: { kind: "terminal" },
      output: this.terminal,
      source: INTERACTIVE_SOURCE,
      loops: 0,
      canReturn: false,
      isTopLevel: true,
    });
  }

  /** `exit` in the interactive shell itself: back to the shell that started it, if there is one. */
  leaveShell({ jump, state }: Jump): ShellState {
    const { parent } = state.session;
    if (jump.kind !== "exit") {
      throw new Error(`"${jump.kind}" outside of its command`);
    }
    if (parent === undefined) {
      const notice: CommandNotice = { key: "last-shell-not-simulated" };
      this.events.push({ kind: "notice", command: "exit", notice });
      return withExitStatus(state, ABORT_STATUS);
    }
    this.write("stderr", state.session.isLogin === true ? "logout\n" : "exit\n");
    return withExitStatus({ world: state.world, session: parent }, jump.exitStatus);
  }

  private write(stream: OutputStream, text: string): void {
    if (text === "") {
      return;
    }
    const last = this.events.at(-1);
    if (
      this.events.length > this.shownEvents &&
      last?.kind === "output" &&
      last.stream === stream
    ) {
      this.events[this.events.length - 1] = { ...last, text: last.text + text };
    } else {
      this.events.push({ kind: "output", stream, text });
    }
  }

  /** What the player gave next; stops the input if there is nothing yet. */
  private nextInput(waitsFor: WaitingFor): TypedInput {
    for (const attempt of this.attempts) {
      attempt.release();
    }
    const input = this.typed?.shift();
    if (input === undefined) {
      throw new Waiting(waitsFor);
    }
    this.shownEvents = this.events.length;
    return input;
  }

  /** The next line the player typed, or Ctrl+D. */
  private nextTyped(hidden: boolean): TypedLine {
    const input = this.nextInput({ kind: "line", hidden });
    if (input.kind === "editor") {
      throw new Error("the editor is not open");
    }
    this.events.push({ kind: "typed", input, hidden });
    return input;
  }

  /** What the editor asks its command for next. */
  private nextRequest(session: EditorSession): EditorRequest {
    const input = this.nextInput({ kind: "editor", session });
    if (input.kind !== "editor") {
      throw new Error("the editor takes no lines");
    }
    return input.request;
  }

  /** Counts a command or a round of a loop; stops an input that would run on and on. */
  private step(command: string): void {
    this.steps += 1;
    if (this.steps > MAX_STEPS) {
      throw endless(command);
    }
  }

  /** Runs `body` one level deeper: a function, a script or a substitution. */
  private deeper<T>(command: string, body: () => T): T {
    if (this.depth >= MAX_DEPTH) {
      throw endless(command);
    }
    this.depth += 1;
    try {
      return body();
    } finally {
      this.depth -= 1;
    }
  }

  private runLists(state: ShellState, script: Script, scope: Scope): ShellState {
    let current = state;
    for (const list of script.lists) {
      checkSameShell(state, current, list.start);
      current = this.runAndOrList(current, list, scope);
    }
    return current;
  }

  private runAndOrList(state: ShellState, list: AndOrList, scope: Scope): ShellState {
    let current = this.runPipeline(state, list.first, scope);
    for (const part of list.rest) {
      const succeeded = current.session.exitStatus === 0;
      if (part.operator === "&&" ? succeeded : !succeeded) {
        checkSameShell(state, current, part.pipeline.start);
        current = this.runPipeline(current, part.pipeline, scope);
      }
    }
    return current;
  }

  private runPipeline(state: ShellState, pipeline: Pipeline, scope: Scope): ShellState {
    const [only, ...more] = pipeline.commands;
    const result =
      only !== undefined && more.length === 0
        ? this.runCommand(state, only, scope)
        : this.runPipedCommands(state, pipeline.commands, scope);
    return pipeline.negated === true
      ? withExitStatus(result, result.session.exitStatus === 0 ? 1 : 0)
      : result;
  }

  /** Runs each command in a subshell, with the output of one as the input of the next. */
  private runPipedCommands(
    state: ShellState,
    commands: readonly Command[],
    scope: Scope,
  ): ShellState {
    let current = state;
    let { input } = scope;
    commands.forEach((command, index) => {
      const isLast = index === commands.length - 1;
      const capture = new Capture(scope.output);
      const output = isLast ? scope.output : capture;
      const inner = { ...scope, input, output, loops: 0, isTopLevel: false };
      const start = { world: current.world, session: state.session };
      current = this.inSubshell(start, () => this.runCommand(start, command, inner));
      input = textInput(capture.text);
    });
    return current;
  }

  /**
   * Runs `body` in a subshell of `state`: only its changes to the world and its exit status stay,
   * and `exit`, `return` or a discarded input end only the subshell.
   */
  private inSubshell(state: ShellState, body: () => ShellState): ShellState {
    let result: ShellState;
    try {
      result = body();
    } catch (failure) {
      if (failure instanceof Discard) {
        result = withExitStatus(failure.state, DISCARD_STATUS);
      } else if (failure instanceof Jump) {
        const { jump } = failure;
        result = withExitStatus(failure.state, "exitStatus" in jump ? jump.exitStatus : 0);
      } else {
        this.leaveSession(() => state.session);
        throw failure;
      }
    }
    const { exitStatus } = result.session;
    return withExitStatus({ world: result.world, session: state.session }, exitStatus);
  }

  /** After a stop: the session goes back from the one of a function or a subshell. */
  private leaveSession(leave: (session: Session) => Session): void {
    if (this.lastState !== undefined) {
      const { world, session } = this.lastState;
      this.lastState = { world, session: leave(session) };
    }
  }

  /**
   * Runs `body`, which changed the session in a way that `leave` takes back, also when the
   * commands stop or jump out of it.
   */
  private withSession(leave: (session: Session) => Session, body: () => ShellState): ShellState {
    try {
      const { world, session } = body();
      return { world, session: leave(session) };
    } catch (failure) {
      if (failure instanceof Discard) {
        const { world, session } = failure.state;
        throw new Discard({ world, session: leave(session) });
      }
      if (failure instanceof Jump) {
        const { world, session } = failure.state;
        throw new Jump(failure.jump, { world, session: leave(session) });
      }
      this.leaveSession(leave);
      throw failure;
    }
  }

  private runCommand(state: ShellState, command: Command, scope: Scope): ShellState {
    this.lastState = state;
    switch (command.kind) {
      case "simple":
        return this.runSimpleCommand(state, command, scope);
      case "function": {
        const functions = new Map(state.session.functions);
        functions.set(command.name, { definition: command, source: scope.source });
        return withExitStatus({ ...state, session: { ...state.session, functions } }, 0);
      }
      case "if":
      case "while":
      case "until":
      case "for":
      case "arithmetic-for":
      case "case":
      case "group":
      case "subshell":
      case "arithmetic":
        this.step(command.kind);
        return this.runCompoundCommand(state, command, scope);
    }
  }

  private runCompoundCommand(
    state: ShellState,
    command: CompoundCommand,
    scope: Scope,
  ): ShellState {
    const inner = { ...scope, isTopLevel: false };
    if (command.redirections.length === 0) {
      return this.runBody(state, command, inner);
    }
    const streams = new CommandStreams(scope.input, scope.output, this.clock);
    const redirected = this.redirect(state, command.redirections, streams, scope);
    if (redirected.kind === "unsupported") {
      this.lastState = redirected.state;
      throw unsupported(redirected.feature, redirected.start);
    }
    const { world, session } = redirected.state;
    if (redirected.kind === "failed") {
      return withExitStatus({ world: streams.flush(world), session }, REDIRECTION_FAILED);
    }
    const input = streams.innerInput(world);
    const result = this.runBody(redirected.state, command, { ...inner, input, output: streams });
    return { world: streams.flush(result.world), session: result.session };
  }

  private runBody(state: ShellState, command: CompoundCommand, scope: Scope): ShellState {
    switch (command.kind) {
      case "if": {
        let current = state;
        for (const { condition, body } of command.branches) {
          current = this.runLists(current, condition, scope);
          if (current.session.exitStatus === 0) {
            return this.runLists(current, body, scope);
          }
        }
        const done = withExitStatus(current, 0);
        return command.otherwise === undefined
          ? done
          : this.runLists(current, command.otherwise, scope);
      }
      case "while":
      case "until": {
        const { condition, body, kind } = command;
        return this.runLoop(state, scope, kind, (current, inner) => {
          const checked = this.runLists(current, condition, inner);
          const goesOn = (checked.session.exitStatus === 0) === (kind === "while");
          return goesOn ? { state: checked, body } : { state: checked };
        });
      }
      case "for": {
        if (!VARIABLE_NAME.test(command.name)) {
          const prefix = messagePrefix(scope.source, command.start);
          scope.output.write("stderr", `${prefix}\`${command.name}': not a valid identifier\n`);
          return withExitStatus(state, 1);
        }
        let start = state;
        let words = state.session.positional ?? [];
        if (command.words !== undefined) {
          const expanded = this.expand(state, command.words, scope);
          start = { world: expanded.world, session: expanded.session };
          words = expanded.fields;
        }
        let index = 0;
        let isReadonly = false;
        // A function, because the compiler does not see that the loop changes `isReadonly`.
        const hasFailed = (): boolean => isReadonly;
        const result = this.runLoop(start, scope, "for", ({ world, session }) => {
          const word = words[index];
          index += 1;
          if (word === undefined) {
            return { state: { world, session } };
          }
          const changed = assignVariable(session, command.name, word);
          if (changed === undefined) {
            this.reportReadonly(command.name, command.start, scope);
            isReadonly = true;
            return { state: { world, session } };
          }
          return { state: { world, session: changed }, body: command.body };
        });
        return hasFailed() ? withExitStatus(result, ABORT_STATUS) : result;
      }
      case "arithmetic-for":
        return this.runArithmeticFor(state, command, scope);
      case "case":
        return this.runCase(state, command, scope);
      case "group":
        return this.runLists(state, command.body, scope);
      case "subshell": {
        const inner = { ...scope, loops: 0 };
        return this.inSubshell(state, () => this.runLists(state, command.body, inner));
      }
      case "arithmetic": {
        const result = this.arithmetic(state, command.expression, command.start, scope);
        return result === undefined
          ? withExitStatus(state, ABORT_STATUS)
          : withExitStatus(result.state, result.value === 0n ? 1 : 0);
      }
    }
  }

  /**
   * Runs a loop: `next` prepares a round and returns its commands, or none if the loop is over.
   * The exit status is that of the last command that ran in the loop, or 0.
   */
  private runLoop(
    state: ShellState,
    scope: Scope,
    name: string,
    next: (
      state: ShellState,
      scope: Scope,
    ) => { readonly state: ShellState; readonly body?: Script },
  ): ShellState {
    const inner = { ...scope, loops: scope.loops + 1 };
    let current = state;
    let exitStatus = 0;
    for (;;) {
      this.step(name);
      try {
        const round = next(current, inner);
        current = round.state;
        if (round.body === undefined) {
          return withExitStatus(current, exitStatus);
        }
        current = this.runLists(current, round.body, inner);
        ({ exitStatus } = current.session);
      } catch (failure) {
        if (!(failure instanceof Jump) || !("count" in failure.jump)) {
          throw failure;
        }
        const { kind, count } = failure.jump;
        current = withExitStatus(failure.state, 0);
        exitStatus = 0;
        if (count > 1) {
          throw new Jump({ kind, count: count - 1 }, current);
        }
        if (kind === "break") {
          return current;
        }
      }
    }
  }

  private runArithmeticFor(
    state: ShellState,
    command: ArithmeticForCommand,
    scope: Scope,
  ): ShellState {
    let failed = false;
    // A function, because the compiler does not see that `evaluate` changes `failed`.
    const hasFailed = (): boolean => failed;
    const evaluate = (current: ShellState, expression: Expression | undefined) => {
      if (expression === undefined) {
        return { state: current, value: 1n };
      }
      const result = this.arithmetic(current, expression, command.start, scope);
      failed ||= result === undefined;
      return result ?? { state: current, value: 0n };
    };
    let isFirst = true;
    const start = evaluate(state, command.init).state;
    if (hasFailed()) {
      return withExitStatus(start, ABORT_STATUS);
    }
    const result = this.runLoop(start, scope, "for", (current) => {
      const updated = isFirst ? current : evaluate(current, command.update).state;
      isFirst = false;
      const checked = evaluate(updated, command.condition);
      return hasFailed() || checked.value === 0n
        ? { state: checked.state }
        : { state: checked.state, body: command.body };
    });
    return hasFailed() ? withExitStatus(result, ABORT_STATUS) : result;
  }

  /** The exit status of the last `$(…)` in a command without a name, or 0 if it has none. */
  private lastSubstitutionStatus(): number {
    return this.substitutionStatus ?? 0;
  }

  /** The value of the expression in `((…))`, or `undefined` after bash's error message. */
  private arithmetic(
    state: ShellState,
    { parts }: Expression,
    start: number,
    scope: Scope,
  ): { readonly state: ShellState; readonly value: bigint } | undefined {
    const result = expandArithmetic(state, parts, start, this.substitution(scope, start));
    if (result.ok) {
      const { value, world, session } = result;
      return { value, state: { world, session } };
    }
    if (result.error.kind === "unsupported") {
      throw unsupported(result.error.feature, start);
    }
    const prefix = messagePrefix(scope.source, start);
    const about = result.error.isReadonly === true ? "" : "((: ";
    scope.output.write("stderr", `${prefix}${about}${result.error.message}\n`);
    return undefined;
  }

  private runCase(state: ShellState, command: CaseCommand, scope: Scope): ShellState {
    const { word } = command;
    const expanded = expandText(
      state,
      word.parts,
      word.start,
      this.substitution(scope, word.start),
    );
    if (!expanded.ok) {
      throw this.expansionFailure(expanded.error, state, scope);
    }
    let current: ShellState = { world: expanded.world, session: expanded.session };
    let exitStatus = 0;
    let fallsThrough = false;
    for (const clause of command.clauses) {
      let matches = fallsThrough;
      for (const pattern of matches ? [] : clause.patterns) {
        const substitute = this.substitution(scope, pattern.start);
        const compiled = expandPattern(current, pattern.parts, pattern.start, substitute);
        if (!compiled.ok) {
          throw this.expansionFailure(compiled.error, current, scope);
        }
        current = { world: compiled.world, session: compiled.session };
        if (matchesPattern(compiled.pattern, expanded.value)) {
          matches = true;
          break;
        }
      }
      if (!matches) {
        continue;
      }
      current = this.runLists(withExitStatus(current, 0), clause.body, scope);
      ({ exitStatus } = current.session);
      if (clause.terminator === ";;") {
        break;
      }
      fallsThrough = clause.terminator === ";&";
    }
    return withExitStatus(current, exitStatus);
  }

  /** Runs the commands of `$(…)` for the expansions of the command at `offset`. */
  private substitution(scope: Scope, offset: number): Substitution {
    return (state, text) => {
      const output = new Capture(scope.output);
      const firstLine = lineAt(scope.source, offset);
      const source: ShellSource = { ...scope.source, text, firstLine };
      const inner = { ...scope, output, source, loops: 0, isTopLevel: false };
      const result = this.deeper("$( )", () =>
        this.inSubshell(state, () => this.runText(state, inner, source.name)),
      );
      this.substitutionStatus = result.session.exitStatus;
      if (output.text.length > MAX_TEXT_LENGTH) {
        throw unsupported("large-text", offset);
      }
      return { world: result.world, output: output.text };
    };
  }

  /**
   * Parses and runs the commands of `scope.source`. Like bash, which reads a script line by line,
   * it runs the lines before a syntax error; the messages about one start with `syntaxName`.
   */
  private runText(state: ShellState, scope: Scope, syntaxName: string): ShellState {
    const { source } = scope;
    const aliases = state.session.shellName === undefined ? state.session.aliases : undefined;
    const { parsed, warnings } = parseWholeText(source, {
      historyExpansion: false,
      ...(aliases === undefined ? {} : { aliases }),
    });
    let current = state;
    let discardedUntil = 0;
    for (const list of (parsed.ok ? parsed.script : (parsed.before ?? { lists: [] })).lists) {
      if (list.start < discardedUntil) {
        continue;
      }
      checkSameShell(state, current, list.start);
      while (warnings[0] !== undefined && warnings[0].start < list.end) {
        scope.output.write("stderr", warnings.shift()?.text ?? "");
      }
      try {
        current = this.runAndOrList(current, list, scope);
      } catch (failure) {
        if (!(failure instanceof Discard) || source.style === "interactive") {
          throw failure;
        }
        // Only the rest of the line is lost in a script.
        current = withExitStatus(failure.state, failure.scriptStatus);
        const lineEnd = source.text.indexOf("\n", list.end);
        discardedUntil = lineEnd === -1 ? source.text.length + 1 : lineEnd;
      }
    }
    if (parsed.ok) {
      return current;
    }
    const { error } = parsed;
    this.lastState = current;
    if (error.kind === "unsupported") {
      const { feature, start } = error;
      throw new Abort({ kind: "syntax-unsupported", feature, start });
    }
    const style = source.style === "interactive" ? "bash" : source.style;
    const named: ShellSource = { ...source, style, name: syntaxName };
    scope.output.write("stderr", syntaxErrorMessage(error, named));
    return withExitStatus(current, SYNTAX_ERROR_STATUS);
  }

  /** Runs `script` in a new shell with the exported variables of the session. */
  private runScriptShell(
    state: ShellState,
    script: ShellScript,
    input: Input,
    output: Output,
  ): ShellState {
    const { text, style, name, args } = script;
    const { host, credentials, cwd, umask } = state.session;
    const environment = environmentOf(state.session);
    const session: Session = {
      host,
      credentials,
      cwd,
      umask,
      variables: new Map([["IFS", DEFAULT_IFS], ...environment, ["PWD", cwd]]),
      exported: new Set([...environment.keys(), "PWD"]),
      exitStatus: 0,
      history: EMPTY_HISTORY,
      positional: args,
      shellName: name,
    };
    const source: ShellSource = { style, name, text, firstLine: 1 };
    const scope = { input, output, source, loops: 0, canReturn: false, isTopLevel: false };
    return this.deeper(name, () =>
      this.inSubshell(state, () =>
        this.runText({ world: state.world, session }, scope, script.syntaxName ?? name),
      ),
    );
  }

  /** Expands `words` for a command; an error ends it. */
  private expand(
    state: ShellState,
    words: readonly Word[],
    scope: Scope,
  ): ShellState & { readonly fields: readonly string[] } {
    const start = words[0]?.start ?? 0;
    const substitute = this.substitution(scope, start);
    const expanded = expandWords(state.world, state.session, words, substitute);
    if (!expanded.ok) {
      throw this.expansionFailure(expanded.error, state, scope);
    }
    return expanded;
  }

  /** The failure to throw after an expansion error: a notice, or bash's message and a discard. */
  private expansionFailure(error: ExpansionError, state: ShellState, scope: Scope): Error {
    switch (error.kind) {
      case "unsupported":
        return unsupported(error.feature, error.start);
      case "failed": {
        const prefix = messagePrefix(scope.source, error.start);
        scope.output.write("stderr", `${prefix}${error.message}\n`);
        const exitStatus = error.exitStatus ?? DISCARD_STATUS;
        return new Discard(withExitStatus(state, exitStatus), exitStatus);
      }
    }
  }

  private runSimpleCommand(state: ShellState, command: SimpleCommand, scope: Scope): ShellState {
    this.substitutionStatus = undefined;
    const expanded = this.expand(state, command.words, scope);
    // Arithmetic in the words may have set variables, which stay after the command.
    const before: ShellState = { world: expanded.world, session: expanded.session };
    const [name, ...args] = expanded.fields;
    this.step(name ?? "=");
    // Before a command, bash leaves out an assignment to a readonly variable and runs the command.
    const { state: assigned, made } = this.assign(
      before,
      command.assignments,
      scope,
      name !== undefined,
    );
    // The command finds the variables assigned before its name in its environment.
    const commandSession =
      name === undefined ? assigned.session : exportAll(assigned.session, made);
    const streams = new CommandStreams(scope.input, scope.output, this.clock);
    const redirected = this.redirect(
      { world: assigned.world, session: commandSession },
      command.redirections,
      streams,
      scope,
    );
    const opened = redirected.state.world;
    if (redirected.kind === "unsupported") {
      // The files opened before the stop stay, like every other change before a stop. Without a
      // command name that includes the assignments, which are made before the redirections.
      const session = name === undefined ? commandSession : before.session;
      this.lastState = { world: opened, session };
      throw unsupported(redirected.feature, redirected.start);
    }
    if (name === undefined) {
      // Without a command name the assignments stay, even after a failed redirection.
      const exitStatus =
        redirected.kind === "opened" ? this.lastSubstitutionStatus() : REDIRECTION_FAILED;
      return withExitStatus({ world: streams.flush(opened), session: commandSession }, exitStatus);
    }
    const leave = (session: Session): Session => restoreVariables(session, before.session, made);
    const finish = (world: World, exitStatus: number): ShellState =>
      withExitStatus({ world: streams.flush(world), session: before.session }, exitStatus);
    if (redirected.kind === "failed") {
      return finish(opened, REDIRECTION_FAILED);
    }
    const start: ShellState = { world: opened, session: commandSession };
    this.lastState = { world: opened, session: before.session };
    const shellFunction = commandSession.functions?.get(name);
    if (shellFunction !== undefined) {
      return this.withSession(leave, () => {
        const result = this.callFunction(start, name, args, shellFunction, streams, scope);
        return { world: streams.flush(result.world), session: result.session };
      });
    }
    const prefix = messagePrefix(scope.source, command.start);
    const isDash = scope.source.style === "dash";
    const resolved: Resolution =
      isDash && BASH_ONLY_BUILTINS.has(name)
        ? { kind: "not-found" }
        : this.resolve(start, name, args);
    switch (resolved.kind) {
      case "not-found": {
        const problem = isDash ? "not found" : "command not found";
        streams.write("stderr", `${prefix}${name}: ${problem}\n`);
        return finish(opened, COMMAND_NOT_FOUND);
      }
      case "error":
        streams.write("stderr", `${prefix}${name}: ${resolved.message}\n`);
        return finish(opened, resolved.exitStatus);
      case "not-simulated":
        this.lastState = { world: streams.flush(opened), session: before.session };
        throw new Abort({
          kind: "notice",
          command: resolved.name,
          notice: { key: "command-not-simulated" },
        });
      case "command":
        break;
    }
    return this.withSession(leave, () => {
      const result = this.callCommand(start, resolved, streams, scope, prefix);
      if ("stop" in result) {
        // Like after an unsupported redirection: the files opened before the stop stay, and so
        // do the changes the command made before it.
        this.lastState = { world: streams.flush(result.world ?? opened), session: before.session };
        const stopped = result.command ?? resolved.name;
        throw new Abort({ kind: "notice", command: stopped, notice: result.stop });
      }
      if ("discard" in result) {
        const session = result.session ?? commandSession;
        const { exitStatus } = state.session;
        throw new Discard(withExitStatus({ world: streams.flush(opened), session }, exitStatus));
      }
      if ("jump" in result) {
        throw new Jump(result.jump, { world: streams.flush(opened), session: commandSession });
      }
      checkExitStatus(name, result.exitStatus);
      const session = result.session ?? commandSession;
      const world = streams.flush(result.world ?? opened);
      return withExitStatus({ world, session }, result.exitStatus);
    });
  }

  /** Finds the builtin or program that `name` stands for and the arguments it gets. */
  private resolve(state: ShellState, name: string, args: readonly string[]): Resolution {
    const { world, session } = state;
    const search: ProgramSearch = { world, session, isProgram: (name) => this.isProgram(name) };
    if (!name.includes("/")) {
      const implementation = this.commands(name);
      const isBuiltin = SHELL_ONLY_BUILTINS.has(name);
      const [path] = isBuiltin ? [] : searchPath(search, name);
      const found = path === undefined ? undefined : programAt(search, path);
      if (path !== undefined && found?.kind === "file") {
        return this.resolveFile(search, path, found.node, args, 0);
      }
      if (path === undefined && isAdminProgram(name)) {
        // Only root has `/usr/sbin` in `PATH` (ADR 0188).
        return { kind: "not-found" };
      }
      if (implementation !== undefined) {
        return { kind: "command", run: implementation, name, args };
      }
      return KNOWN_COMMANDS.has(name) ? { kind: "not-simulated", name } : { kind: "not-found" };
    }
    return this.resolvePath(search, name, args, 0);
  }

  private isProgram(name: string): boolean {
    return (
      !SHELL_ONLY_BUILTINS.has(name) &&
      (this.commands(name) !== undefined || KNOWN_COMMANDS.has(name))
    );
  }

  private resolvePath(
    search: ProgramSearch,
    path: string,
    args: readonly string[],
    level: number,
  ): Resolution {
    const found = programAt(search, path);
    switch (found.kind) {
      case "command": {
        const implementation = this.commands(found.name);
        return implementation === undefined
          ? { kind: "not-simulated", name: path }
          : { kind: "command", run: implementation, name: path, args };
      }
      case "file":
        return this.resolveFile(search, path, found.node, args, level);
      case "error": {
        const exitStatus = found.error === "ENOENT" ? COMMAND_NOT_FOUND : COMMAND_NOT_EXECUTABLE;
        return { kind: "error", message: ERROR_MESSAGES[found.error], exitStatus };
      }
    }
  }

  /**
   * An executable file is a script: the program of its first line, `#!PROGRAM [ARGUMENT]`, runs
   * it, or bash if it has no such line.
   */
  private resolveFile(
    search: ProgramSearch,
    path: string,
    node: FileNode,
    args: readonly string[],
    level: number,
  ): Resolution {
    const interpreter = /^#![ \t]*([^ \t\n]+)[ \t]*([^\n]*)/u.exec(node.content);
    const [, program = "/bin/bash", argument = ""] = interpreter ?? [];
    if (level >= MAX_INTERPRETERS) {
      const message = `${program}: bad interpreter: ${ERROR_MESSAGES.ELOOP}`;
      return { kind: "error", message, exitStatus: COMMAND_NOT_EXECUTABLE };
    }
    const scriptArgs = [...(argument.trim() === "" ? [] : [argument.trim()]), path, ...args];
    const resolved = this.resolvePath(search, program, scriptArgs, level + 1);
    if (interpreter === null && resolved.kind === "command") {
      // Without such a line the shell itself reads the script, under its own name.
      return { ...resolved, name: "bash" };
    }
    if (resolved.kind !== "error" || level > 0) {
      return resolved;
    }
    return resolved.exitStatus === COMMAND_NOT_FOUND
      ? { ...resolved, message: "cannot execute: required file not found" }
      : { ...resolved, message: `${program}: bad interpreter: ${resolved.message}` };
  }

  private callFunction(
    state: ShellState,
    name: string,
    args: readonly string[],
    { definition, source }: ShellFunction,
    streams: CommandStreams,
    scope: Scope,
  ): ShellState {
    const { positional, locals } = state.session;
    const session: Session = { ...state.session, positional: args, locals: new Map() };
    const leave = (after: Session): Session => ({ ...restoreLocals(after), positional, locals });
    const inner: Scope = {
      ...scope,
      input: streams.innerInput(state.world),
      output: streams,
      source: scope.source.style === "interactive" ? scope.source : source,
      loops: 0,
      canReturn: true,
      isTopLevel: false,
    };
    return this.withSession(leave, () =>
      this.deeper(name, () =>
        this.untilReturn(() =>
          this.runCommand({ world: state.world, session }, definition.body, inner),
        ),
      ),
    );
  }

  /** Runs `body`, which `return` ends. */
  private untilReturn(body: () => ShellState): ShellState {
    try {
      return body();
    } catch (failure) {
      if (failure instanceof Jump && failure.jump.kind === "return") {
        return withExitStatus(failure.state, failure.jump.exitStatus);
      }
      throw failure;
    }
  }

  /**
   * Runs a builtin or a program with the streams of the command. If it reads from the terminal,
   * it gets what the player typed.
   */
  private callCommand(
    state: ShellState,
    { run, name, args }: FoundCommand,
    streams: CommandStreams,
    scope: Scope,
    prefix: string,
  ): CommandResult {
    const isBuiltin = !name.includes("/") && (SHELL_ONLY_BUILTINS.has(name) || isBashBuiltin(name));
    const call = (stdin: StandardInput, attempt: Attempt): CommandResult => {
      const shared = this.sharedContext(name, streams, scope, attempt, stdin, (text) =>
        isBuiltin ? text.replace(/^bash: /gmu, prefix) : text,
      );
      this.attempts.push(attempt);
      try {
        return run({ ...shared, ...state, name, args, stdin });
      } catch (failure) {
        if (!(failure instanceof OutputLimit)) {
          throw failure;
        }
        // Like a stop: the output before it stays, also in files, but the command's changes are
        // lost, because it never returned them.
        return { stop: { key: "large-output-not-simulated" } };
      } finally {
        this.attempts.pop();
      }
    };
    const stdin = streams.stdin(state.world);
    if (this.typed === undefined || stdin.kind !== "terminal") {
      return call(stdin, new Attempt(true));
    }
    return this.converse(name, call, streams);
  }

  /** Runs a command whose standard input is the terminal, where the player can type. */
  private converse(
    name: string,
    call: (stdin: StandardInput, attempt: Attempt) => CommandResult,
    streams: CommandStreams,
  ): CommandResult {
    const readLine = (options?: { readonly hidden: boolean }): string | undefined => {
      const input = this.nextTyped(options?.hidden ?? false);
      return input.kind === "line" ? input.text : undefined;
    };
    const edit = (session: EditorSession): EditorRequest => this.nextRequest(session);
    const first = new Attempt(false);
    let result: CommandResult;
    try {
      result = call({ kind: "terminal", readLine, edit }, first);
    } finally {
      first.release();
    }
    if (!("stop" in result) || result.stop.key !== "terminal-input-not-simulated") {
      return result;
    }
    // The command reads its whole input: it runs again with the text the player typed.
    let shown: readonly Chunk[] = first.chunks;
    const show = (chunks: readonly Chunk[]): boolean => {
      const added = addedOutput(shown, chunks);
      for (const { stream, text } of added ?? []) {
        streams.write(stream, text);
      }
      shown = added === undefined ? shown : chunks;
      return added !== undefined;
    };
    let text = "";
    for (let input = this.nextTyped(false); input.kind === "line"; input = this.nextTyped(false)) {
      text += `${input.text}\n`;
      if (LINE_COMMANDS.has(name)) {
        const attempt = new Attempt(false);
        call({ kind: "text", text }, attempt);
        show(attempt.chunks);
      }
    }
    const last = new Attempt(false);
    result = call({ kind: "text", text }, last);
    if (!show(last.chunks)) {
      last.release();
    }
    return result;
  }

  /** What a command and its children share, with output that goes to `streams`. */
  private sharedContext(
    name: string,
    streams: CommandStreams,
    scope: Scope,
    attempt: Attempt,
    stdin: StandardInput,
    shellMessage: (text: string) => string,
  ): SharedContext {
    // What the command may still write (ADR 0172).
    let remaining = MAX_TEXT_LENGTH;
    const write = (stream: OutputStream, text: string): void => {
      remaining -= text.length;
      this.written += text.length;
      if (remaining < 0 || this.written > MAX_INPUT_OUTPUT) {
        throw new OutputLimit();
      }
      attempt.write(stream, text, () => {
        streams.write(stream, text);
      });
    };
    const outer = streams.terminal("stdout");
    const terminal: CommandTerminal | undefined = outer && {
      columns: outer.columns,
      clearScreen: (clearsScrollback) => {
        attempt.do(() => {
          outer.clearScreen(clearsScrollback);
        });
      },
      showGameOutput: (output) => {
        attempt.do(() => {
          outer.showGameOutput(output);
        });
      },
      runFullScreen: (program) => {
        attempt.do(() => {
          outer.runFullScreen(program);
        });
      },
    };
    const output: Output = {
      write,
      terminal: (stream) => (stream === "stdout" ? terminal : streams.terminal(stream)),
      file: (stream) => streams.file(stream),
      flush: (world) => world,
    };
    const shell: ShellAccess = {
      loops: scope.loops,
      canReturn: scope.canReturn,
      canStartShell: scope.isTopLevel && stdin.kind === "terminal" && terminal !== undefined,
      runText: (text, start, file) => {
        const { style, name: shellName } = scope.source;
        const syntaxName =
          file === undefined
            ? `${shellName}: ${name}`
            : style === "interactive"
              ? `${shellName}: ${file}`
              : file;
        // The lines of `eval` count from the line of the command, those of a file from 1.
        const source: ShellSource =
          file === undefined || style === "interactive"
            ? { ...scope.source, text }
            : { style, name: file, text, firstLine: 1 };
        const inner: Scope = {
          ...scope,
          input: inputOf(stdin),
          output,
          source,
          canReturn: scope.canReturn || file !== undefined,
        };
        const body = (): ShellState => this.runText(start, inner, syntaxName);
        return this.deeper(name, () => (file === undefined ? body() : this.untilReturn(body)));
      },
      runScript: (script, start) => {
        const input = script.isInput === true ? textInput("") : inputOf(stdin);
        const { world, session } = this.runScriptShell(start, script, input, output);
        return { world, exitStatus: session.exitStatus };
      },
    };
    const shared: SharedContext = {
      terminal,
      stdoutFile: streams.file("stdout"),
      clock: this.clock,
      stdout: (text) => {
        write("stdout", text);
      },
      stderr: (text) => {
        write("stderr", shellMessage(text));
      },
      runCommand: (child, options) => this.runChild(shared, name, child, options ?? {}),
      isCommand: (candidate) =>
        this.commands(candidate) !== undefined || KNOWN_COMMANDS.has(candidate),
      shell,
    };
    return shared;
  }

  /** Runs a child of the command with the streams `shared` (`CommandContext.runCommand`). */
  private runChild(
    shared: SharedContext,
    parent: string,
    child: ChildCommand,
    { inShell = false, startsShell = false }: ChildOptions,
  ): ChildResult {
    const { name, session, world } = child;
    if (!inShell && SHELL_ONLY_BUILTINS.has(name)) {
      return { kind: "not-found" };
    }
    this.step(name);
    const resolved = this.resolve({ world, session }, name, child.args);
    switch (resolved.kind) {
      case "not-found":
        return { kind: "not-found" };
      case "not-simulated": {
        const stop: CommandStop = { stop: { key: "command-not-simulated" }, command: name, world };
        return { kind: "stop", stop };
      }
      case "error":
        if (resolved.exitStatus === COMMAND_NOT_FOUND && !inShell) {
          return { kind: "not-found" };
        }
        shared.stderr(`${inShell ? "bash" : parent}: ${name}: ${resolved.message}\n`);
        return { kind: "exit", exitStatus: resolved.exitStatus, world, session };
      case "command":
        break;
    }
    const result = resolved.run({
      ...shared,
      ...child,
      name: resolved.name,
      args: resolved.args,
      shell: {
        ...shared.shell,
        canStartShell: (inShell || startsShell) && shared.shell.canStartShell,
      },
    });
    if ("stop" in result) {
      const command = result.command ?? name;
      return { kind: "stop", stop: { ...result, command, world: result.world ?? world } };
    }
    if ("discard" in result) {
      const changed = inShell ? (result.session ?? session) : session;
      return { kind: "exit", exitStatus: DISCARD_STATUS, world, session: changed };
    }
    if ("jump" in result) {
      throw new Jump(result.jump, { world, session });
    }
    const { exitStatus } = result;
    checkExitStatus(name, exitStatus);
    return {
      kind: "exit",
      exitStatus,
      world: result.world ?? world,
      session: inShell || startsShell ? (result.session ?? session) : session,
    };
  }

  /** Writes bash's or dash's message for an assignment to the readonly variable `name`. */
  private reportReadonly(name: string, start: number, scope: Scope): void {
    const message = scope.source.style === "dash" ? `${name}: is read only` : readonlyMessage(name);
    scope.output.write("stderr", `${messagePrefix(scope.source, start)}${message}\n`);
  }

  /**
   * Applies `assignments` from left to right; each one sees the variables set before it. Returns
   * those it `made`: a readonly variable is skipped if `skipsReadonly` is true, and else ends the
   * line.
   */
  private assign(
    state: ShellState,
    assignments: readonly Assignment[],
    scope: Scope,
    skipsReadonly: boolean,
  ): { readonly state: ShellState; readonly made: readonly Assignment[] } {
    const made: Assignment[] = [];
    let current = state;
    for (const assignment of assignments) {
      const substitute = this.substitution(scope, assignment.start);
      const { world, session } = current;
      const expanded = expandAssignment(world, session, assignment, substitute);
      if (!expanded.ok) {
        throw this.expansionFailure(expanded.error, current, scope);
      }
      const { value } = expanded;
      const previous = assignment.append
        ? (expanded.session.variables.get(assignment.name) ?? "")
        : "";
      if (previous.length + value.length > MAX_TEXT_LENGTH) {
        throw unsupported("large-text", assignment.start);
      }
      current = { world: expanded.world, session: expanded.session };
      const changed = assignVariable(expanded.session, assignment.name, previous + value);
      if (changed !== undefined) {
        current = { world: expanded.world, session: changed };
        made.push(assignment);
        continue;
      }
      this.reportReadonly(assignment.name, assignment.start, scope);
      if (!skipsReadonly) {
        throw new Discard(withExitStatus(current, DISCARD_STATUS));
      }
    }
    return { state: current, made };
  }

  /**
   * Performs `redirections` from left to right for a command with the session of `state`. Stops
   * at the first redirection that fails, after writing bash's message to the standard error as
   * redirected so far, or at the first one the game does not simulate.
   */
  private redirect(
    state: ShellState,
    redirections: readonly Redirection[],
    streams: CommandStreams,
    scope: Scope,
  ): RedirectionResult {
    let current = state;
    for (const redirection of redirections) {
      const stream = redirectedStream(redirection);
      if (typeof stream !== "string") {
        return { kind: "unsupported", state: current, ...stream };
      }
      const opened = this.performRedirection(current, redirection, stream, streams, scope);
      switch (opened.kind) {
        case "opened":
          current = opened.state;
          break;
        case "failed": {
          const prefix = messagePrefix(scope.source, redirection.start);
          streams.write("stderr", `${prefix}${opened.message}\n`);
          return { kind: "failed", state: current };
        }
        case "unsupported": {
          const { feature, start = redirection.start } = opened;
          return { kind: "unsupported", state: current, feature, start };
        }
      }
    }
    return { kind: "opened", state: current };
  }

  private performRedirection(
    state: ShellState,
    redirection: Redirection,
    stream: RedirectedStream,
    streams: CommandStreams,
    scope: Scope,
  ): OpenResult {
    const { operator, target } = redirection;
    if (operator === "<<" || operator === "<<<") {
      const substitute = this.substitution(scope, target.start);
      const expanded = expandText(state, target.parts, target.start, substitute);
      if (!expanded.ok) {
        throw this.expansionFailure(expanded.error, state, scope);
      }
      streams.readFrom(textInput(operator === "<<" ? expanded.value : `${expanded.value}\n`));
      return { kind: "opened", state: { world: expanded.world, session: expanded.session } };
    }
    const expanded = this.expandTarget(state, target, scope);
    if (expanded.kind === "unsupported") {
      return expanded;
    }
    const [path, ...more] = expanded.fields;
    if (path === undefined || more.length > 0) {
      return { kind: "failed", message: `${target.raw}: ambiguous redirect` };
    }
    const next = expanded.state;
    if (stream === "stdin") {
      return operator === "<&" ? duplicateInput(next, path) : openInput(next, path, streams);
    }
    if (operator === ">&" && /^([0-9]+|-)$/u.test(path)) {
      return duplicateOutput(next, path, stream, streams);
    }
    if (operator === ">&" && redirection.fd !== undefined) {
      return { kind: "failed", message: `${target.raw}: ambiguous redirect` };
    }
    const mode = operator === ">>" || operator === "&>>" ? "append" : "truncate";
    const opened = this.openOutput(next, path, mode, stream, streams);
    if (opened.kind === "opened" && (operator === ">&" || operator.startsWith("&"))) {
      streams.duplicate("stderr", "stdout");
    }
    return opened;
  }

  /** The fields of a redirection's target; an unsupported expansion comes back as a result. */
  private expandTarget(
    state: ShellState,
    target: Word,
    scope: Scope,
  ):
    | { readonly kind: "expanded"; readonly state: ShellState; readonly fields: readonly string[] }
    | {
        readonly kind: "unsupported";
        readonly feature: UnsupportedExecution;
        readonly start: number;
      } {
    const substitute = this.substitution(scope, target.start);
    const expanded = expandWords(state.world, state.session, [target], substitute);
    if (expanded.ok) {
      const { world, session, fields } = expanded;
      return { kind: "expanded", state: { world, session }, fields };
    }
    if (expanded.error.kind === "unsupported") {
      return expanded.error;
    }
    throw this.expansionFailure(expanded.error, state, scope);
  }

  /** Opens `path` for writing and connects `stream` to it. */
  private openOutput(
    state: ShellState,
    path: string,
    mode: "append" | "truncate",
    stream: OutputStream,
    streams: CommandStreams,
  ): OpenResult {
    const { world, session } = state;
    const written = writeFile(world, session, { path, text: "", mode }, this.clock);
    if (!written.ok) {
      return { kind: "failed", message: `${path}: ${ERROR_MESSAGES[written.error]}` };
    }
    const append = mode === "append";
    streams.redirect(
      stream,
      written.isDevice
        ? DISCARDED
        : { kind: "file", file: { host: session.host, path: written.path, append } },
    );
    return { kind: "opened", state: { world: written.world, session } };
  }
}

/** Opens `path` for reading and connects standard input to it. */
function openInput(state: ShellState, path: string, streams: CommandStreams): OpenResult {
  const { world, session } = state;
  const read = openForReading(world, session, path);
  if (!read.ok) {
    return { kind: "failed", message: `${path}: ${ERROR_MESSAGES[read.error]}` };
  }
  const { opened } = read;
  if (opened.kind === "file") {
    streams.readFrom({ kind: "file", host: session.host, path: opened.path });
  } else {
    streams.readFrom(inputOf(opened));
  }
  return { kind: "opened", state };
}

/** `<&N`: only file descriptor 0 is open for reading. */
function duplicateInput(state: ShellState, source: string): OpenResult {
  if (Number(source) === 0) {
    return { kind: "opened", state };
  }
  return duplicationProblem(source);
}

/** `>&N`: sends `stream` where file descriptor `source` goes now. */
function duplicateOutput(
  state: ShellState,
  source: string,
  stream: OutputStream,
  streams: CommandStreams,
): OpenResult {
  switch (Number(source)) {
    case 1:
      streams.duplicate(stream, "stdout");
      return { kind: "opened", state };
    case 2:
      streams.duplicate(stream, "stderr");
      return { kind: "opened", state };
    default:
      return duplicationProblem(source);
  }
}

/** Bash's error for a descriptor that is not open, or the notice for what it can do otherwise. */
function duplicationProblem(source: string): OpenResult {
  return Number(source) > 2
    ? { kind: "failed", message: `${source}: Bad file descriptor` }
    : { kind: "unsupported", feature: "file-descriptor" };
}

/** The notice for commands that would run until the player presses Ctrl+C. */
function endless(command: string): Abort {
  const notice: CommandNotice = { key: "endless-command-not-simulated" };
  return new Abort({ kind: "notice", command, notice });
}

/**
 * Stops the input before the commands at `start` if a command before them started a new
 * interactive shell: the real shell runs them only after that one ends.
 */
function checkSameShell(before: ShellState, now: ShellState, start: number): void {
  if (shellLevel(before.session) !== shellLevel(now.session)) {
    throw unsupported("input-after-new-shell", start);
  }
}

/** How many shells wait for `session` to end. */
function shellLevel(session: Session): number {
  return session.parent === undefined ? 0 : 1 + shellLevel(session.parent);
}

/** Builtins of bash that are programs too; the shell writes their messages itself. */
const PROGRAM_BUILTINS: ReadonlySet<string> = new Set([
  "[",
  "echo",
  "false",
  "kill",
  "printf",
  "pwd",
  "test",
  "true",
]);

function isBashBuiltin(name: string): boolean {
  return PROGRAM_BUILTINS.has(name);
}

/** Builtins of bash that dash, Debian's `sh`, does not have. */
const BASH_ONLY_BUILTINS: ReadonlySet<string> = new Set(
  (
    "bind builtin caller compgen complete compopt declare dirs disown enable help hint history let " +
    "logout mapfile popd pushd readarray shopt source suspend typeset"
  ).split(" "),
);

/** How many scripts may be the interpreter of each other. */
const MAX_INTERPRETERS = 4;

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
