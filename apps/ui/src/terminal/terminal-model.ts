// The state of the game's terminal (ROADMAP M3.3, ADR 0095): the screen with its scrollback,
// the input line with its cursor, and what the keys do to them, like bash 5.2 with readline 8.2
// in an xterm-compatible terminal. Every function is pure: it takes a state and returns the next
// one, so the React component only stores states and draws them, and the tests need no DOM.
//
// The shell itself is a session of the gameplay package, a level's or the playground's (ADR 0165,
// ADR 0166); the engine computes the prompt,
// the completion and the history navigation. This module owns what readline and the terminal
// emulator add: the line editing, when Tab lists, the question before long lists, Ctrl+C, Ctrl+L,
// the continuation prompt and the scrollback.
//
// A command that reads from the terminal waits for what the player types (ADR 0187): the session
// runs the whole input again with each line the player adds, and the screen shows only the events
// that are new (`WaitingCommand`). The editor of `nano` waits in the same way (ADR 0195): it covers
// the terminal, and the input runs again when the player saves or closes the file.

import {
  acceptHistoryLine,
  answerEditor,
  AT_NEW_LINE,
  type CompletionMatch,
  completionQuestion,
  CONTINUATION_PROMPT,
  createGameClock,
  editorKey,
  type EditorSession,
  type EditorSize,
  type EditorState,
  type EditorStep,
  formatCompletionList,
  type GameOutputKind,
  type HistoryNavigation,
  nextHistory,
  openEditor,
  openPager,
  pagerKey,
  type PagerSize,
  type PagerState,
  previousHistory,
  recordHistory,
  type Session,
  typeInEditor,
  type TypedInput,
} from "@penguin-ops/engine";
import {
  completeInput,
  type GameEvent,
  interruptLevelInput,
  levelPrompt,
  type InteractiveOptions,
  type LevelSession,
  type PlaygroundSession,
  runInput,
  runPlaygroundInput,
  type TerminalEvent,
  type WaitingInput,
} from "@penguin-ops/gameplay";

import { HINT_COUNT } from "../tickets/ticket-progress";

/**
 * How a piece of text is drawn: plain terminal text, or one of the coloured parts of Debian's
 * prompt, `user@host` (bold green) and the working directory (bold blue).
 */
export type SpanStyle = "plain" | "prompt-user" | "prompt-directory";

/** A piece of a line in one style. */
export interface Span {
  readonly text: string;
  readonly style: SpanStyle;
}

/** A terminal event that the game explains with a notice instead of terminal output. */
export type NoticeEvent = Extract<
  TerminalEvent,
  { readonly kind: "unsupported" | "notice" | "syntax-unsupported" }
>;

/**
 * What a game command shows in the terminal (ADR 0103): the game's overview (`help`), the
 * description of a command (`help NAME`) or that the game does not know it, the hint with its
 * number from 1 to `HINT_COUNT` (`hint`), or that every hint is shown already.
 */
export type GameMessage =
  | { readonly kind: "help" }
  | { readonly kind: "help-topic"; readonly topic: string }
  | { readonly kind: "help-unknown"; readonly topic: string }
  | { readonly kind: "hint"; readonly number: number }
  | { readonly kind: "no-more-hints" }
  /** `hint` in the playground, which has no ticket and so no hints (ADR 0166). */
  | { readonly kind: "no-hints" }
  /** The game failed while it ran the input, which therefore did not run (ADR 0172). */
  | { readonly kind: "input-failed" };

/** The shell a terminal runs: a level being played, or a visit to the playground (ADR 0166). */
export type TerminalSession = LevelSession | PlaygroundSession;

/** Whether `session` is a visit to the playground rather than a level. */
export function isPlaygroundSession(session: TerminalSession): session is PlaygroundSession {
  return "playground" in session;
}

/** A finished line of the screen. `id` is unique within a terminal and never reused. */
export type ScreenLine =
  /** Text the terminal shows: output, or an echoed prompt with its input. */
  | { readonly kind: "text"; readonly id: number; readonly spans: readonly Span[] }
  /** A game notice: the game, not the shell, says something (ADR 0052). */
  | { readonly kind: "notice"; readonly id: number; readonly event: NoticeEvent }
  /** The text of a game command (ADR 0103), in the game's voice like a notice. */
  | { readonly kind: "game"; readonly id: number; readonly message: GameMessage };

/** What the terminal shows above the input line. */
export interface Screen {
  /** The finished lines, oldest first; at most `SCROLLBACK_LINES`. */
  readonly lines: readonly ScreenLine[];
  /**
   * The index in `lines` of the first line of the page, the lines after the last screen clear
   * (`clear -x`, Ctrl+L). The lines before it are scrollback above the screen.
   */
  readonly pageStart: number;
  /**
   * The text on the current line that the output left without a line break (`echo -n`); the
   * next prompt follows it on the same line, like in a real terminal.
   */
  readonly partial: readonly Span[];
  /** The ID of the next line. */
  readonly nextId: number;
}

/** readline's question before a long list of matches, waiting for y or n. */
export interface CompletionQuestion {
  readonly text: string;
  readonly matches: readonly CompletionMatch[];
}

/** The whole state of a terminal. */
export interface TerminalState {
  /** The ticket being played or the playground: the world and the player's shell. */
  readonly session: TerminalSession;
  /** The game time; every input that runs moves it forward (`runInput`). */
  readonly time: number;
  readonly screen: Screen;
  /** The input line as typed, without the prompt. */
  readonly line: string;
  /** The cursor as an offset in `line` (UTF-16 code units), from 0 to `line.length`. */
  readonly cursor: number;
  /**
   * The earlier lines of an input that needs more lines (an open quote, a trailing `|`), joined
   * with line breaks; `undefined` when the next line starts a new input.
   */
  readonly pending: string | undefined;
  /** Where the input line is in the history (ADR 0066). */
  readonly navigation: HistoryNavigation;
  /** Whether the last key was a Tab that left the line unchanged: the next Tab lists (ADR 0065). */
  readonly tabUnchanged: boolean;
  /** readline's question before a long list, while it waits for the answer. */
  readonly question: CompletionQuestion | undefined;
  /**
   * What happened in the game after the last input that ran (`runInput`): steps, the solved
   * ticket, tips and extra goals. Every input that runs replaces it with a new list, also an
   * empty one, so the terminal component tells new events from old ones by identity; every other
   * change keeps it.
   */
  readonly gameEvents: readonly GameEvent[];
  /**
   * The output of the last input that ran as the rules saw it ("" before the first one), for the
   * developer mode's live view of the rules (ADR 0127).
   */
  readonly output: string;
  /**
   * The kinds of the game commands' texts that the last input that ran showed (none before the
   * first one), which `game_output` rules see, for the same view (ADR 0161).
   */
  readonly gameOutput: readonly GameOutputKind[];
  /**
   * The full-screen program that runs on the whole terminal (ADR 0149), with the events of its
   * input that follow it; `undefined` while the shell has the terminal.
   */
  readonly program: RunningProgram | undefined;
  /**
   * The running command that waits for the player to type (ADR 0187), as `cat` or `read` do. The
   * input line then holds what the player types for it, and there is no prompt; `undefined` while
   * the shell reads the line.
   */
  readonly waiting: WaitingCommand | undefined;
}

/** An input whose command waits for the player to type. */
export interface WaitingCommand {
  readonly input: string;
  /** The session before the input, from which it runs again with every line the player adds. */
  readonly session: TerminalSession;
  /** The session if the player presses Ctrl+C now. */
  readonly interrupted: TerminalSession;
  /** What the player typed for the input so far. */
  readonly typed: readonly TypedInput[];
  /** Whether the terminal must not show what the player types, as for a password. */
  readonly hidden: boolean;
  /** How many events of the input are on the screen already. */
  readonly shownEvents: number;
  /** The editor of `nano` if the command waits for it (ADR 0195). */
  readonly editor: EditorState | undefined;
}

/**
 * A full-screen program the terminal runs: the pager of `less`, the events of the input after
 * it, which the terminal shows once the player quits it, and the hints shown before them.
 */
export interface RunningProgram {
  readonly pager: PagerState;
  readonly rest: readonly TerminalEvent[];
  readonly hintsShown: HintsShown;
}

/**
 * How many of the ticket's hints the player has seen, or `"no-ticket"` in the playground, where
 * `hint` has none to show.
 */
type HintsShown = number | "no-ticket";

/**
 * The most lines the terminal keeps. Debian's GNOME Terminal keeps 10,000 lines of scrollback by
 * default; older lines are dropped.
 */
export const SCROLLBACK_LINES = 10_000;

/** What readline echoes when Ctrl+C interrupts the input line. */
const INTERRUPT_ECHO = "^C";

/** The bell (BEL), which makes no mark on the screen. */
const BELL = 0x07;

/** DEL, which the Backspace key sends (readline's RUBOUT). */
const DELETE = "\u007f";

/** A new terminal for a session that just started at the game time `time`. */
export function createTerminal(session: TerminalSession, time: number): TerminalState {
  return {
    session,
    time,
    screen: { lines: [], pageStart: 0, partial: [], nextId: 0 },
    line: "",
    cursor: 0,
    pending: undefined,
    navigation: AT_NEW_LINE,
    tabUnchanged: false,
    question: undefined,
    gameEvents: [],
    output: "",
    gameOutput: [],
    program: undefined,
    waiting: undefined,
  };
}

/**
 * The prompt before the input line: Debian's `PS1`, `PS2` while an input continues, or none while a
 * command waits for the player to type.
 */
export function promptSpans(state: TerminalState): readonly Span[] {
  if (state.waiting !== undefined) {
    return [];
  }
  if (state.pending !== undefined) {
    return [{ text: CONTINUATION_PROMPT, style: "plain" }];
  }
  const prompt = levelPrompt(state.session);
  return [
    { text: prompt.userAtHost, style: "prompt-user" },
    { text: ":", style: "plain" },
    { text: prompt.directory, style: "prompt-directory" },
    { text: `${prompt.sign} `, style: "plain" },
  ];
}

/** The line the cursor is on, split at the cursor, as the terminal draws it. */
export interface ActiveLine {
  /** Everything before the cursor: the partial output, the prompt and the input up to it. */
  readonly before: readonly Span[];
  /** The character under the cursor, a space at the end of the line. */
  readonly atCursor: string;
  /** The input after the character under the cursor. */
  readonly after: string;
}

/**
 * The current line: the partial output, the prompt and the input line with the cursor, or
 * readline's question with the cursor after it. Control characters are shown like readline
 * shows them, in caret notation (`^X`). A line break or tab under the cursor is drawn after it,
 * so that the cursor stays one cell wide.
 */
export function activeLine(state: TerminalState): ActiveLine {
  const { screen, question, line, cursor } = state;
  if (question !== undefined) {
    return { before: [...screen.partial, plain(question.text)], atCursor: " ", after: "" };
  }
  if (state.waiting?.hidden === true) {
    return { before: screen.partial, atCursor: " ", after: "" };
  }
  const next = nextBoundary(line, cursor);
  const character = line.slice(cursor, next);
  const drawnAfter = character === "\n" || character === "\t" || character === "";
  return {
    before: joinSpans([
      ...screen.partial,
      ...promptSpans(state),
      plain(visibleText(line.slice(0, cursor))),
    ]),
    atCursor: drawnAfter ? " " : visibleText(character),
    after: visibleText(drawnAfter ? line.slice(cursor) : line.slice(next)),
  };
}

/**
 * Types `text` at the cursor. Line breaks of a paste (`\r\n`, `\r`) become `\n` and stay in the
 * line, as with bash's bracketed paste: Enter runs them all. While readline asks its question,
 * the first character answers it and the rest is typed after.
 */
export function insertText(state: TerminalState, text: string, columns: number): TerminalState {
  let current = state;
  let rest = text.replace(/\r\n?/gu, "\n");
  while (current.question !== undefined && rest !== "") {
    const answer = String.fromCodePoint(rest.codePointAt(0) ?? 0);
    current = answerQuestion(current, answer, columns);
    rest = rest.slice(answer.length);
  }
  if (rest === "") {
    return current;
  }
  const { line, cursor } = current;
  return edited(current, line.slice(0, cursor) + rest + line.slice(cursor), cursor + rest.length);
}

/** Backspace (readline's `backward-delete-char`); while readline asks, it answers "no". */
export function deleteBackward(state: TerminalState, columns: number): TerminalState {
  if (state.question !== undefined) {
    return answerQuestion(state, DELETE, columns);
  }
  const { line, cursor } = state;
  if (cursor === 0) {
    return state;
  }
  const start = previousBoundary(line, cursor);
  return edited(state, line.slice(0, start) + line.slice(cursor), start);
}

/**
 * Ctrl+D: at the end of a line it does what Delete does (`delete-char`). On an empty line it ends
 * the input: a command that waits for the player finds the end of its input, and a shell that
 * another shell started ends, as with `exit`. The player's first shell stays open.
 */
export function endInput(state: TerminalState, columns: number, hintsShown = 0): TerminalState {
  const { waiting, session } = state;
  if (state.question !== undefined || state.line !== "") {
    return waiting === undefined ? deleteForward(state) : state;
  }
  if (waiting !== undefined) {
    return runTyped(state, waiting, { kind: "end" }, columns, hintsShown);
  }
  if (state.pending !== undefined || session.shell.parent === undefined) {
    return state;
  }
  const screen = { ...state.screen, partial: currentLineSpans(state) };
  return runLine(state, screen, "exit", columns, hintsShown);
}

/** Delete (Debian's `/etc/inputrc` binds it to `delete-char`): removes the character under the cursor. */
export function deleteForward(state: TerminalState): TerminalState {
  const { line, cursor } = state;
  if (state.question !== undefined || cursor === line.length) {
    return state;
  }
  return edited(state, line.slice(0, cursor) + line.slice(nextBoundary(line, cursor)), cursor);
}

/** Left (`backward-char`). */
export function moveLeft(state: TerminalState): TerminalState {
  return moveTo(state, previousBoundary(state.line, state.cursor));
}

/** Right (`forward-char`). */
export function moveRight(state: TerminalState): TerminalState {
  return moveTo(state, nextBoundary(state.line, state.cursor));
}

/** Home and Ctrl+A (`beginning-of-line`). */
export function moveToStart(state: TerminalState): TerminalState {
  return moveTo(state, 0);
}

/** End and Ctrl+E (`end-of-line`). */
export function moveToEnd(state: TerminalState): TerminalState {
  return moveTo(state, state.line.length);
}

/** Up (`previous-history`, ADR 0066). */
export function historyUp(state: TerminalState): TerminalState {
  if (state.question !== undefined || state.waiting !== undefined) {
    return state;
  }
  const step = previousHistory(state.session.shell, state.navigation, state.line);
  return {
    ...state,
    session: { ...state.session, shell: step.session },
    navigation: step.navigation,
    line: step.line,
    cursor: step.cursor,
    tabUnchanged: false,
  };
}

/** Down (`next-history`, ADR 0066). */
export function historyDown(state: TerminalState): TerminalState {
  if (state.question !== undefined || state.waiting !== undefined) {
    return state;
  }
  const step = nextHistory(state.session.shell, state.navigation, state.line);
  return {
    ...state,
    session: { ...state.session, shell: step.session },
    navigation: step.navigation,
    line: step.line,
    cursor: step.cursor,
    tabUnchanged: false,
  };
}

/**
 * Tab (`complete`, ADR 0065). The first Tab applies the completion. A Tab right after a Tab that
 * left the line unchanged lists the matches below the input line, in columns for a terminal
 * `columns` wide, and shows the prompt and the line again; from `COMPLETION_QUERY_ITEMS`
 * matches on, readline first asks whether to show them all. A command that waits for the player
 * gets the tab as a character.
 */
export function pressTab(state: TerminalState, columns: number): TerminalState {
  if (state.question !== undefined) {
    return state;
  }
  if (state.waiting !== undefined) {
    return insertText(state, "\t", columns);
  }
  const completion = completeInput(state.session, state.line, state.cursor);
  if (!state.tabUnchanged) {
    const unchanged = completion.line === state.line && completion.cursor === state.cursor;
    return { ...state, line: completion.line, cursor: completion.cursor, tabUnchanged: unchanged };
  }
  const { matches } = completion;
  if (matches.length === 0) {
    return state;
  }
  const screen = finishLine(state.screen, currentLineSpans(state));
  const question = completionQuestion(matches.length);
  if (question !== undefined) {
    return { ...state, screen, question: { text: question, matches } };
  }
  return { ...state, screen: showText(screen, formatCompletionList(matches, columns)) };
}

/**
 * The level session of a terminal that plays a level, as the developer bench's rule view needs
 * it. Throws for a terminal of the playground, which has no rules.
 */
export function levelSessionOf(state: TerminalState): LevelSession {
  if (isPlaygroundSession(state.session)) {
    throw new Error("The terminal plays the playground, not a level.");
  }
  return state.session;
}

/** `session` with the shell `shell`, of the same kind. */
function withShell<State extends TerminalSession>(session: State, shell: Session): State {
  return { ...session, shell };
}

/** What a session did with an input: a level's result, or the playground's without game events. */
type SessionInputResult =
  | { readonly kind: "incomplete" }
  | {
      readonly kind: "ran";
      readonly session: TerminalSession;
      readonly terminal: readonly TerminalEvent[];
      readonly game: readonly GameEvent[];
      readonly output: string;
      readonly gameOutput: readonly GameOutputKind[];
    }
  | WaitingInput<TerminalSession>;

/** No game events: what every input in the playground gives. */
const NO_GAME_EVENTS: readonly GameEvent[] = [];

/** Runs `input` in a level with its rules, or in the playground without any (ADR 0165). */
function runSessionInput(
  session: TerminalSession,
  input: string,
  options: InteractiveOptions,
): SessionInputResult {
  if (!isPlaygroundSession(session)) {
    return runInput(session, input, options);
  }
  const result = runPlaygroundInput(session, input, options);
  return result.kind === "ran" ? { ...result, game: NO_GAME_EVENTS } : result;
}

/**
 * Enter (`accept-line`). The prompt and the line stay on the screen. The line, after the earlier
 * lines of an incomplete input, goes to the session: an input that needs another line
 * waits for it behind the continuation prompt; any other input runs, and its output and notices
 * follow on the screen. The game time moves on as the session runs the input. While readline
 * asks its question, Enter changes nothing.
 *
 * `hintsShown` is how many of the ticket's hints the player has seen before this input; each
 * `hint` of the input shows the next one, or says that every hint is shown (ADR 0103). The game
 * screen counts them with the input's `hint-requested` game events. In the playground, `hint`
 * says that there are no hints, and no input has game events (ADR 0166).
 *
 * While a command waits for the player to type (ADR 0187), the line goes to that command. A pasted
 * text of several lines goes to it line by line; what the command leaves is the next input line.
 */
export function submit(state: TerminalState, columns: number, hintsShown = 0): TerminalState {
  if (state.question !== undefined) {
    return state;
  }
  if (state.waiting !== undefined) {
    const [line = "", ...rest] = state.line.split("\n");
    const typed: TypedInput = { kind: "line", text: line };
    const next = runTyped(state, state.waiting, typed, columns, hintsShown);
    if (rest.length === 0) {
      return next;
    }
    const left = edited(next, rest.join("\n"), rest.join("\n").length);
    return next.waiting === undefined ? left : submit(left, columns, hintsShown);
  }
  const screen = finishLine(state.screen, currentLineSpans(state));
  const input = state.pending === undefined ? state.line : `${state.pending}\n${state.line}`;
  return runLine(state, screen, input, columns, hintsShown);
}

/** Runs `input`, a new input of the shell, below what is on `screen`. */
function runLine(
  state: TerminalState,
  screen: Screen,
  input: string,
  columns: number,
  hintsShown: number,
): TerminalState {
  const session = withShell(
    state.session,
    acceptHistoryLine(state.session.shell, state.navigation),
  );
  return run(
    state,
    screen,
    { input, session, typed: [], shownEvents: 0, editor: undefined },
    columns,
    hintsShown,
  );
}

/** Runs the input of `waiting` again, with `typed` as what the player typed last. */
function runTyped(
  state: TerminalState,
  waiting: WaitingCommand,
  typed: TypedInput,
  columns: number,
  hintsShown: number,
): TerminalState {
  const again = { ...waiting, typed: [...waiting.typed, typed] };
  return run(state, state.screen, again, columns, hintsShown);
}

/** An input to run: its text, the session before it, and how far it came before. */
type InputRun = Pick<WaitingCommand, "input" | "session" | "typed" | "shownEvents" | "editor">;

function run(
  state: TerminalState,
  screen: Screen,
  { input, session, typed, shownEvents, editor }: InputRun,
  columns: number,
  hintsShown: number,
): TerminalState {
  const clock = createGameClock(state.time);
  let result: SessionInputResult;
  try {
    result = runSessionInput(session, input, { clock, terminal: { columns }, typed });
  } catch (error) {
    return inputFailed(
      state,
      screen,
      withShell(session, recordHistory(session.shell, input)),
      error,
    );
  }
  const next: TerminalState = {
    ...state,
    line: "",
    cursor: 0,
    navigation: AT_NEW_LINE,
    tabUnchanged: false,
    time: clock.now(),
    waiting: undefined,
  };
  if (result.kind === "incomplete") {
    return { ...next, session, screen, pending: input };
  }
  const hints: HintsShown = isPlaygroundSession(session)
    ? "no-ticket"
    : hintsShown + result.terminal.slice(0, shownEvents).filter(isHint).length;
  const shown = showEvents(screen, result.terminal.slice(shownEvents), hints);
  switch (result.kind) {
    case "waiting": {
      const { waitsFor, interrupted, terminal } = result;
      return {
        ...next,
        ...shown,
        pending: undefined,
        waiting: {
          input,
          session,
          interrupted,
          typed,
          hidden: waitsFor.kind === "line" && waitsFor.hidden,
          shownEvents: terminal.length,
          editor: waitsFor.kind === "editor" ? editorAfter(editor, waitsFor.session) : undefined,
        },
      };
    }
    case "ran":
      return {
        ...next,
        ...shown,
        session: result.session,
        pending: undefined,
        // A copy, so that every input that runs has a list of its own (see `gameEvents`).
        gameEvents: [...result.game],
        output: result.output,
        gameOutput: result.gameOutput,
      };
  }
}

/** The editor after the command answered it, or after it opened a file. */
function editorAfter(
  before: EditorState | undefined,
  { opening, reply }: EditorSession,
): EditorState {
  return before === undefined || reply === undefined
    ? openEditor(opening, before)
    : answerEditor(before, reply);
}

/** Whether `event` shows a hint of the ticket. */
function isHint(event: TerminalEvent): boolean {
  return event.kind === "game-output" && event.output.kind === "hint";
}

/**
 * The state after the game failed while it ran an input (ADR 0172): the input is in the history,
 * but nothing of it ran, and the game time stays. The terminal says so in the game's own voice,
 * and the error goes to the console for a bug report.
 */
function inputFailed(
  state: TerminalState,
  screen: Screen,
  session: TerminalSession,
  error: unknown,
): TerminalState {
  console.error("PenguinOps could not run an input:", error);
  return {
    ...state,
    line: "",
    cursor: 0,
    navigation: AT_NEW_LINE,
    tabUnchanged: false,
    session,
    screen: addLine(screen, { kind: "game", id: screen.nextId, message: { kind: "input-failed" } }),
    pending: undefined,
    waiting: undefined,
    gameEvents: [],
    output: "",
    gameOutput: [],
  };
}

/**
 * Ctrl+C: readline echoes `^C` after the line and drops it, with the earlier lines of an
 * incomplete input; the next prompt is the primary one, and the shell's exit status becomes 130.
 * While readline asks its question, the question line gets the `^C`. A command that waits for the
 * player to type ends, and what the input did before stays.
 */
export function interrupt(state: TerminalState): TerminalState {
  const { waiting } = state;
  const shown =
    state.question === undefined
      ? currentLineSpans(state)
      : [...state.screen.partial, plain(state.question.text)];
  return {
    ...state,
    session: waiting === undefined ? interruptLevelInput(state.session) : waiting.interrupted,
    waiting: undefined,
    screen: finishLine(state.screen, [...shown, plain(INTERRUPT_ECHO)]),
    line: "",
    cursor: 0,
    pending: undefined,
    navigation: AT_NEW_LINE,
    tabUnchanged: false,
    question: undefined,
  };
}

/**
 * Ctrl+L (`clear-screen`): the screen is cleared and the prompt and the line are drawn again at
 * its top; the lines before stay in the scrollback, like `clear -x`. While readline asks its
 * question or a command waits for the player to type, Ctrl+L changes nothing.
 */
export function clearScreen(state: TerminalState): TerminalState {
  if (state.question !== undefined || state.waiting !== undefined) {
    return state;
  }
  return { ...state, screen: clearPage(state.screen), tabUnchanged: false };
}

/** The page of the screen: the lines since the last screen clear. */
export function pageLines(screen: Screen): readonly ScreenLine[] {
  return screen.lines.slice(screen.pageStart);
}

/** The scrollback: the lines before the last screen clear. */
export function scrollbackLines(screen: Screen): readonly ScreenLine[] {
  return screen.lines.slice(0, screen.pageStart);
}

/**
 * Text as the terminal shows it: tabs and line breaks stay (the screen lays them out), the bell
 * makes no mark, and the other C0 control characters and DEL appear in caret notation (`^[`,
 * `^?`). The game's terminal does not interpret escape sequences yet (ADR 0095).
 */
export function visibleText(text: string): string {
  let visible = "";
  for (const character of text) {
    const code = character.charCodeAt(0);
    const control = code < 0x20 || code === 0x7f;
    if (!control || character === "\t" || character === "\n") {
      visible += character;
    } else if (code !== BELL) {
      visible += `^${code === 0x7f ? "?" : String.fromCharCode(code + 0x40)}`;
    }
  }
  return visible;
}

/** readline's answer to its question: y, Y or space lists; n, N or DEL does not; others wait. */
function answerQuestion(state: TerminalState, key: string, columns: number): TerminalState {
  const { question } = state;
  if (question === undefined) {
    return state;
  }
  const yes = key === "y" || key === "Y" || key === " ";
  const no = key === "n" || key === "N" || key === DELETE;
  if (!yes && !no) {
    return state;
  }
  const screen = finishLine(state.screen, [plain(question.text)]);
  return {
    ...state,
    question: undefined,
    screen: yes ? showText(screen, formatCompletionList(question.matches, columns)) : screen,
  };
}

/** The current line as it stands: partial output, prompt and the whole input line. */
function currentLineSpans(state: TerminalState): readonly Span[] {
  if (state.waiting?.hidden === true) {
    return state.screen.partial;
  }
  return [...state.screen.partial, ...promptSpans(state), plain(visibleText(state.line))];
}

function edited(state: TerminalState, line: string, cursor: number): TerminalState {
  return { ...state, line, cursor, tabUnchanged: false };
}

function moveTo(state: TerminalState, cursor: number): TerminalState {
  // The terminal itself, unlike readline, has no keys to move in the line.
  if (state.question !== undefined || state.waiting !== undefined) {
    return state;
  }
  return { ...state, cursor, tabUnchanged: false };
}

/**
 * A key for the full-screen program (ADR 0149), on a terminal of `size`. When the program quits,
 * the terminal shows the rest of its input's events, which may start the next program.
 */
export function programKey(state: TerminalState, key: string, size: PagerSize): TerminalState {
  const { program } = state;
  if (program === undefined) {
    return state;
  }
  const pager = pagerKey(program.pager, key, size);
  if (pager === "quit") {
    return { ...state, ...showEvents(state.screen, program.rest, program.hintsShown) };
  }
  return pager === program.pager ? state : { ...state, program: { ...program, pager } };
}

/** The editor of `nano` that has the terminal, if it runs and no other program covers it. */
export function openedEditor(state: TerminalState): EditorState | undefined {
  return state.program === undefined ? state.waiting?.editor : undefined;
}

/**
 * A key for the editor (ADR 0195), named like nano names it (`editorKeyOf`), or `text` that the
 * player types or pastes, on a terminal of `size`. When the player saves or closes the file, the
 * command goes on; `hintsShown` as for `submit`.
 */
export function editInTerminal(
  state: TerminalState,
  input: { readonly key: string } | { readonly text: string },
  size: EditorSize,
  hintsShown = 0,
): TerminalState {
  const { waiting } = state;
  const editor = openedEditor(state);
  if (editor === undefined || waiting === undefined) {
    return state;
  }
  const step: EditorStep =
    "key" in input
      ? editorKey(editor, input.key, size)
      : typeInEditor(editor, input.text.replace(/\r\n?/gu, "\n"), size);
  const edited = { ...waiting, editor: step.state };
  return step.request === undefined
    ? { ...state, waiting: edited }
    : runTyped(state, edited, { kind: "editor", request: step.request }, size.columns, hintsShown);
}

/**
 * Shows the events of an input: output text, screen clears, the texts of game commands and game
 * notices, in order, until a full-screen program starts: it takes the terminal, and the events
 * after it wait until the player quits it. The hints of the input continue after the
 * `hintsShown` hints seen before.
 */
function showEvents(
  screen: Screen,
  events: readonly TerminalEvent[],
  hintsShown: HintsShown,
): { readonly screen: Screen; readonly program: RunningProgram | undefined } {
  let hints = hintsShown;
  let current = screen;
  for (const [index, event] of events.entries()) {
    switch (event.kind) {
      case "output":
        current = showText(current, event.text);
        break;
      case "typed":
        // The terminal shows what the player types, but not a password and not Ctrl+D.
        if (event.input.kind === "line" && !event.hidden) {
          current = showText(current, `${event.input.text}\n`);
        }
        break;
      case "clear-screen":
        current = event.clearsScrollback
          ? { lines: [], pageStart: 0, partial: [], nextId: current.nextId }
          : clearPage(current);
        break;
      case "unsupported":
      case "notice":
      case "syntax-unsupported": {
        const finished = finishPartial(current);
        current = addLine(finished, { kind: "notice", id: finished.nextId, event });
        break;
      }
      case "game-output": {
        const finished = finishPartial(current);
        let message: GameMessage;
        if (event.output.kind === "hint") {
          if (hints === "no-ticket") {
            message = { kind: "no-hints" };
          } else {
            hints += 1;
            message =
              hints <= HINT_COUNT ? { kind: "hint", number: hints } : { kind: "no-more-hints" };
          }
        } else {
          message = event.output;
        }
        current = addLine(finished, { kind: "game", id: finished.nextId, message });
        break;
      }
      case "full-screen":
        return {
          screen: current,
          program: {
            pager: openPager(event.program.files),
            rest: events.slice(index + 1),
            hintsShown: hints,
          },
        };
    }
  }
  return { screen: current, program: undefined };
}

/** Finishes a partial line of output, so that the game's own line starts below it. */
function finishPartial(screen: Screen): Screen {
  return screen.partial.length > 0 ? finishLine(screen, screen.partial) : screen;
}

/**
 * Adds output text: the first piece continues the partial line, every line break finishes a
 * line, and the text after the last line break is the new partial line.
 */
function showText(screen: Screen, text: string): Screen {
  const pieces = visibleText(text).split("\n");
  let current = screen;
  pieces.forEach((piece, index) => {
    const spans = piece === "" ? current.partial : joinSpans([...current.partial, plain(piece)]);
    current =
      index < pieces.length - 1 ? finishLine(current, spans) : { ...current, partial: spans };
  });
  return current;
}

/** Finishes the current line with `spans` (which include the partial line) and starts a new one. */
function finishLine(screen: Screen, spans: readonly Span[]): Screen {
  return addLine(
    { ...screen, partial: [] },
    { kind: "text", id: screen.nextId, spans: joinSpans(spans) },
  );
}

/** Starts a new page: the finished lines and a partial line go to the scrollback. */
function clearPage(screen: Screen): Screen {
  const finished = screen.partial.length > 0 ? finishLine(screen, screen.partial) : screen;
  return { ...finished, pageStart: finished.lines.length };
}

/** Adds a finished line and drops the oldest lines beyond `SCROLLBACK_LINES`. */
function addLine(screen: Screen, line: ScreenLine): Screen {
  const lines = [...screen.lines, line];
  const dropped = Math.max(0, lines.length - SCROLLBACK_LINES);
  return {
    ...screen,
    lines: dropped === 0 ? lines : lines.slice(dropped),
    pageStart: Math.max(0, screen.pageStart - dropped),
    nextId: screen.nextId + 1,
  };
}

/** Joins neighbouring spans of the same style and drops empty ones. */
function joinSpans(spans: readonly Span[]): readonly Span[] {
  const joined: Span[] = [];
  for (const span of spans) {
    const last = joined.at(-1);
    if (span.text === "") {
      continue;
    }
    if (last?.style === span.style) {
      joined[joined.length - 1] = { text: last.text + span.text, style: span.style };
    } else {
      joined.push(span);
    }
  }
  return joined;
}

function plain(text: string): Span {
  return { text, style: "plain" };
}

/** The offset of the character before `index`, a surrogate pair counted as one character. */
function previousBoundary(text: string, index: number): number {
  if (index <= 0) {
    return 0;
  }
  const low = text.charCodeAt(index - 1);
  const high = text.charCodeAt(index - 2);
  return isLowSurrogate(low) && isHighSurrogate(high) ? index - 2 : index - 1;
}

/** The offset after the character at `index`, a surrogate pair counted as one character. */
function nextBoundary(text: string, index: number): number {
  if (index >= text.length) {
    return text.length;
  }
  const high = text.charCodeAt(index);
  const low = text.charCodeAt(index + 1);
  return isHighSurrogate(high) && isLowSurrogate(low) ? index + 2 : index + 1;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}
