// Tests of the terminal model: line editing, Enter with output, notices and continuation lines,
// the game events of an input, Ctrl+C, Ctrl+L and clear, the history keys, Tab with its list and
// question, and the scrollback.
import { baseWorldSchema, levelSchema, playgroundSchema } from "@penguin-ops/content";
import { COMPLETION_QUERY_ITEMS, createGameClock, TIME_PER_INPUT } from "@penguin-ops/engine";
import { startLevel, startPlayground } from "@penguin-ops/gameplay";
import { describe, expect, test, vi } from "vitest";

import {
  activeLine,
  clearScreen,
  createTerminal,
  deleteBackward,
  deleteForward,
  editInTerminal,
  endInput,
  historyDown,
  historyUp,
  insertText,
  interrupt,
  isPlaygroundSession,
  levelSessionOf,
  moveLeft,
  moveRight,
  moveToEnd,
  moveToStart,
  openedEditor,
  pageLines,
  pressTab,
  programKey,
  promptSpans,
  SCROLLBACK_LINES,
  type ScreenLine,
  scrollbackLines,
  submit,
  type TerminalState,
  visibleText,
} from "./terminal-model";

const START_TIME = 1_767_600_000_000;
const COLUMNS = 80;
const MANY_FILES = COMPLETION_QUERY_ITEMS + 20;

const WORLD = baseWorldSchema.parse({
  format: 1,
  id: "office",
  hosts: [
    {
      name: "desk",
      groups: [{ name: "root", gid: 0 }],
      users: [{ name: "root", uid: 0 }],
      files: {
        "/var/log/syslog": "disk full\n",
        "/var/log/long.log": "x\n".repeat(SCROLLBACK_LINES + 50),
        ...Object.fromEntries(
          Array.from({ length: MANY_FILES }, (_, index) => [
            `/many/f${String(index).padStart(3, "0")}`,
            "",
          ]),
        ),
      },
    },
  ],
});

const LEVEL = levelSchema.parse({
  format: 1,
  id: "test-level",
  kind: "main",
  teaches: ["cd"],
  start: { files: { "~/projects/": {}, "~/notes.txt": "hello\n" } },
  goal: { cwd_is: "/var/log" },
  solutions: [["cd /var/log"]],
});

function terminal(): TerminalState {
  const clock = createGameClock(START_TIME);
  const session = startLevel(
    { level: LEVEL, world: WORLD, fileTexts: new Map(), player: "alice" },
    clock,
  );
  return createTerminal(session, clock.now());
}

const PLAYGROUND = playgroundSchema.parse({
  format: 1,
  start: { files: { "~/practice/notes.txt": "practice\n" } },
});

function playgroundTerminal(): TerminalState {
  const clock = createGameClock(START_TIME);
  const session = startPlayground({ playground: PLAYGROUND, world: WORLD, player: "alice" }, clock);
  return createTerminal(session, clock.now());
}

/** Types `text` and presses Enter. */
function run(state: TerminalState, text: string): TerminalState {
  return submit(insertText(state, text, COLUMNS), COLUMNS);
}

/**
 * The text of a screen line; a notice shows its event kind in brackets, a game line its message
 * kind and a hint's number.
 */
function lineText(line: ScreenLine): string {
  switch (line.kind) {
    case "text":
      return line.spans.map((span) => span.text).join("");
    case "notice":
      return `[${line.event.kind}]`;
    case "game":
      return `[${line.message.kind}${line.message.kind === "hint" ? ` ${String(line.message.number)}` : ""}]`;
  }
}

function screenText(state: TerminalState): string[] {
  return state.screen.lines.map(lineText);
}

/** The active line as text, with the cursor shown as `|` before the character under it. */
function shownLine(state: TerminalState): string {
  const { before, atCursor, after } = activeLine(state);
  return `${before.map((span) => span.text).join("")}|${atCursor}${after}`;
}

describe("a new terminal", () => {
  test("shows an empty screen and Debian's prompt", () => {
    const state = terminal();
    expect(state.screen).toEqual({ lines: [], pageStart: 0, partial: [], nextId: 0 });
    expect(promptSpans(state)).toEqual([
      { text: "alice@desk", style: "prompt-user" },
      { text: ":", style: "plain" },
      { text: "~", style: "prompt-directory" },
      { text: "$ ", style: "plain" },
    ]);
    expect(shownLine(state)).toBe("alice@desk:~$ | ");
    expect(state.time).toBe(START_TIME);
  });
});

describe("line editing", () => {
  test("types at the cursor and moves it", () => {
    let state = insertText(terminal(), "lsa", COLUMNS);
    state = moveLeft(state);
    state = insertText(state, " -", COLUMNS);
    expect(state).toMatchObject({ line: "ls -a", cursor: 4 });
    expect(shownLine(state)).toBe("alice@desk:~$ ls -|a");
  });

  test("moves to the start and the end of the line", () => {
    let state = insertText(terminal(), "pwd", COLUMNS);
    state = moveToStart(state);
    expect(state.cursor).toBe(0);
    expect(shownLine(state)).toBe("alice@desk:~$ |pwd");
    expect(moveLeft(state).cursor).toBe(0);
    state = moveToEnd(state);
    expect(state.cursor).toBe(3);
    expect(moveRight(state).cursor).toBe(3);
  });

  test("deletes before and under the cursor", () => {
    let state = insertText(terminal(), "echo", COLUMNS);
    state = deleteBackward(state, COLUMNS);
    expect(state).toMatchObject({ line: "ech", cursor: 3 });
    state = moveToStart(state);
    expect(deleteBackward(state, COLUMNS)).toBe(state);
    state = deleteForward(state);
    expect(state).toMatchObject({ line: "ch", cursor: 0 });
    expect(deleteForward(moveToEnd(state))).toEqual(moveToEnd(state));
  });

  test("treats a character outside the BMP as one character", () => {
    let state = insertText(terminal(), "a😀b", COLUMNS);
    state = moveLeft(moveLeft(state));
    expect(state.cursor).toBe(1);
    expect(shownLine(state)).toBe("alice@desk:~$ a|😀b");
    state = moveRight(state);
    expect(state.cursor).toBe(3);
    state = deleteBackward(state, COLUMNS);
    expect(state).toMatchObject({ line: "ab", cursor: 1 });
    state = insertText(moveToStart(state), "😀", COLUMNS);
    state = moveToStart(state);
    expect(deleteForward(state).line).toBe("ab");
  });

  test("keeps the line breaks of a paste in the line", () => {
    const state = insertText(terminal(), "echo a\r\necho b\recho c", COLUMNS);
    expect(state.line).toBe("echo a\necho b\necho c");
    const ran = submit(state, COLUMNS);
    expect(screenText(ran)).toEqual(["alice@desk:~$ echo a\necho b\necho c", "a", "b", "c"]);
  });

  test("shows control characters in caret notation and the cursor before a line break", () => {
    let state = insertText(terminal(), "a\u0001b\nc", COLUMNS);
    state = moveLeft(moveLeft(moveLeft(state)));
    expect(activeLine(state)).toMatchObject({ atCursor: "b", after: "\nc" });
    state = moveRight(state);
    expect(activeLine(state)).toMatchObject({ atCursor: " ", after: "\nc" });
    state = moveLeft(moveLeft(state));
    expect(activeLine(state).atCursor).toBe("^A");
  });
});

describe("Enter", () => {
  test("keeps the prompt and the input on the screen and shows the output", () => {
    const state = run(terminal(), "pwd");
    expect(screenText(state)).toEqual(["alice@desk:~$ pwd", "/home/alice"]);
    expect(state.screen.lines[0]).toEqual({
      kind: "text",
      id: 0,
      spans: [
        { text: "alice@desk", style: "prompt-user" },
        { text: ":", style: "plain" },
        { text: "~", style: "prompt-directory" },
        { text: "$ pwd", style: "plain" },
      ],
    });
    expect(state).toMatchObject({ line: "", cursor: 0, pending: undefined });
    expect(state.time).toBe(START_TIME + TIME_PER_INPUT);
  });

  test("shows the new working directory in the next prompt", () => {
    const state = run(terminal(), "cd /var/log");
    expect(shownLine(state)).toBe("alice@desk:/var/log$ | ");
    expect(levelSessionOf(state).solved).toBe(true);
  });

  test("shows standard error like standard output", () => {
    const state = run(terminal(), "ls missing");
    expect(screenText(state).at(-1)).toBe("ls: cannot access 'missing': No such file or directory");
  });

  test("shows bash's message for a syntax error", () => {
    expect(screenText(run(terminal(), "ls |")).length).toBe(1);
    const state = run(terminal(), "ls ;;");
    expect(screenText(state).at(-1)).toBe("bash: syntax error near unexpected token `;;'");
  });

  test("puts the next prompt after output without a line break", () => {
    const state = run(terminal(), "echo -n foo");
    expect(screenText(state)).toEqual(["alice@desk:~$ echo -n foo"]);
    expect(shownLine(state)).toBe("fooalice@desk:~$ | ");
    const next = run(state, "pwd");
    expect(screenText(next)).toEqual([
      "alice@desk:~$ echo -n foo",
      "fooalice@desk:~$ pwd",
      "/home/alice",
    ]);
  });

  test("runs an empty line and shows the prompt again", () => {
    const state = submit(terminal(), COLUMNS);
    expect(screenText(state)).toEqual(["alice@desk:~$ "]);
    expect(shownLine(state)).toBe("alice@desk:~$ | ");
  });

  test("continues an incomplete input behind the continuation prompt", () => {
    let state = run(terminal(), 'echo "a');
    expect(state.pending).toBe('echo "a');
    expect(state.time).toBe(START_TIME);
    expect(shownLine(state)).toBe("> | ");
    state = run(state, 'b"');
    expect(screenText(state)).toEqual(['alice@desk:~$ echo "a', '> b"', "a", "b"]);
    expect(state.pending).toBeUndefined();
    expect(shownLine(state)).toBe("alice@desk:~$ | ");
    expect(state.session.shell.history.entries.map((entry) => entry.line)).toEqual(['echo "a\nb"']);
  });

  test("shows a notice for a feature the game does not simulate", () => {
    const state = run(terminal(), "echo $$");
    expect(screenText(state)).toEqual(["alice@desk:~$ echo $$", "[unsupported]"]);
    expect(state.screen.lines[1]).toMatchObject({ kind: "notice", event: { kind: "unsupported" } });
  });

  test("shows a notice for unsupported syntax and for a command's notice", () => {
    expect(screenText(run(terminal(), "ls &")).at(-1)).toBe("[syntax-unsupported]");
    expect(screenText(run(terminal(), "vi")).at(-1)).toBe("[notice]");
  });

  test("finishes a partial line before a notice", () => {
    const state = run(terminal(), "echo -n x; vi");
    expect(screenText(state)).toEqual(["alice@desk:~$ echo -n x; vi", "x", "[notice]"]);
    expect(state.screen.partial).toEqual([]);
  });
});

describe("typing into a running command (ADR 0187)", () => {
  /** Presses Ctrl+D. */
  const end = (state: TerminalState): TerminalState => endInput(state, COLUMNS);

  test("cat repeats each line, without a prompt, until Ctrl+D", () => {
    let state = run(terminal(), "cat");
    expect(shownLine(state)).toBe("| ");
    expect(shownLine(insertText(state, "hel", COLUMNS))).toBe("hel| ");
    state = run(run(state, "hello"), "again");
    expect(screenText(state)).toEqual(["alice@desk:~$ cat", "hello", "hello", "again", "again"]);
    state = end(state);
    expect(state.waiting).toBeUndefined();
    expect(shownLine(state)).toBe("alice@desk:~$ | ");
    expect(state.session.shell.exitStatus).toBe(0);
    expect(state.time).toBe(START_TIME + TIME_PER_INPUT);
  });

  test("the answer follows the question on the same line and stays out of the history", () => {
    let state = run(terminal(), 'read -p "Name: " name; echo "Hi $name"');
    expect(shownLine(state)).toBe("Name: | ");
    state = run(state, "Tux");
    expect(screenText(state).slice(1)).toEqual(["Name: Tux", "Hi Tux"]);
    expect(historyUp(state).line).toBe('read -p "Name: " name; echo "Hi $name"');
  });

  test("a password does not show", () => {
    let state = run(terminal(), 'read -s -p "Password: " word; echo; echo $word');
    state = insertText(state, "secret", COLUMNS);
    expect(shownLine(state)).toBe("Password: | ");
    state = submit(state, COLUMNS);
    expect(screenText(state).slice(1)).toEqual(["Password: ", "secret"]);
  });

  test("Ctrl+C ends the command and keeps what the input did before", () => {
    const waiting = insertText(run(terminal(), "cd /var; cat"), "abc", COLUMNS);
    const state = interrupt(waiting);
    expect(screenText(state)).toEqual(["alice@desk:~$ cd /var; cat", "abc^C"]);
    expect(shownLine(state)).toBe("alice@desk:/var$ | ");
    expect(state.session.shell.exitStatus).toBe(130);
    expect(state.waiting).toBeUndefined();
  });

  test("the keys of readline do nothing, and Tab is a character", () => {
    const state = insertText(run(terminal(), "cat"), "ab", COLUMNS);
    for (const key of [moveLeft, moveToStart, historyUp, historyDown, clearScreen, end]) {
      expect(key(state)).toBe(state);
    }
    expect(pressTab(state, COLUMNS).line).toBe("ab\t");
    expect(deleteBackward(state, COLUMNS).line).toBe("a");
  });

  test("a pasted text goes to the command line by line, the rest to the shell", () => {
    const state = run(run(terminal(), "read a; read b"), "1\n2\necho $a$b");
    expect(state.waiting).toBeUndefined();
    expect(state.line).toBe("echo $a$b");
    expect(screenText(submit(state, COLUMNS)).slice(-2)).toEqual(["alice@desk:~$ echo $a$b", "12"]);
  });

  test("the rules see the input once it ends", () => {
    const waiting = run(terminal(), "cd /var/log; read x");
    expect(waiting.gameEvents).toEqual([]);
    expect(run(waiting, "").gameEvents).toEqual([{ kind: "solved" }]);
  });

  test("counts the hints shown before the command waited", () => {
    const state = run(run(terminal(), "hint; read x; hint"), "");
    expect(screenText(state).filter((line) => line.startsWith("["))).toEqual([
      "[hint 1]",
      "[hint 2]",
    ]);
  });

  test("works in the playground", () => {
    const state = run(run(playgroundTerminal(), "rm -i practice/notes.txt"), "y");
    expect(screenText(state).at(-1)).toBe("rm: remove regular file 'practice/notes.txt'? y");
    expect(screenText(run(state, "ls practice")).at(-1)).toBe("alice@desk:~$ ls practice");
  });
});

describe("Ctrl+D at the prompt (ADR 0187)", () => {
  test("deletes the character under the cursor of a line", () => {
    const state = moveToStart(insertText(terminal(), "ls", COLUMNS));
    expect(endInput(state, COLUMNS).line).toBe("s");
  });

  test("leaves a shell that another shell started, but not the first one", () => {
    const first = terminal();
    expect(endInput(first, COLUMNS)).toBe(first);
    const inner = run(first, "bash");
    const state = endInput(inner, COLUMNS);
    expect(screenText(state)).toEqual(["alice@desk:~$ bash", "alice@desk:~$ exit"]);
    expect(endInput(state, COLUMNS)).toBe(state);
  });
});

describe("an input the game fails to run (ADR 0172)", () => {
  /**
   * Types `text` and presses Enter on a terminal 0 columns wide, which the engine refuses with a
   * RangeError while it runs the input; the error goes to a silenced console.
   */
  function runFailing(state: TerminalState, text: string): TerminalState {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      return submit(insertText(state, text, COLUMNS), 0);
    } finally {
      logged.mockRestore();
    }
  }

  test("shows the input, a game line in place of its output, and a new prompt", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const before = run(terminal(), "pwd");
    const state = submit(insertText(before, "ls", COLUMNS), 0);
    expect(screenText(state).slice(-2)).toEqual(["alice@desk:~$ ls", "[input-failed]"]);
    expect(state).toMatchObject({ line: "", cursor: 0, pending: undefined, output: "" });
    expect(state.time).toBe(before.time);
    expect(state.gameEvents).toEqual([]);
    expect(logged).toHaveBeenCalledWith(
      "PenguinOps could not run an input:",
      expect.any(RangeError),
    );
    logged.mockRestore();
  });

  test("keeps the input in the history, so the player can fetch it again", () => {
    const state = historyUp(runFailing(terminal(), "ls -l"));
    expect(shownLine(state)).toBe("alice@desk:~$ ls -l| ");
  });

  test("ends an incomplete input that was waiting for its next line", () => {
    const waiting = runFailing(terminal(), "echo 'a");
    expect(waiting.pending).toBe("echo 'a");
    const state = runFailing(waiting, "b'");
    expect(state.pending).toBeUndefined();
    expect(screenText(state).at(-1)).toBe("[input-failed]");
    // Like bash, the history keeps the whole input with its lines.
    expect(shownLine(historyUp(state))).toBe("alice@desk:~$ echo 'a\nb'| ");
  });
});

describe("the game events of an input", () => {
  test("start empty", () => {
    expect(terminal().gameEvents).toEqual([]);
  });

  test("are what happened in the game after the input that ran last", () => {
    const solved = run(terminal(), "cd /var/log");
    expect(solved.gameEvents).toEqual([{ kind: "solved" }]);
    const after = run(solved, "pwd");
    expect(after.gameEvents).toEqual([]);
    expect(after.gameEvents).not.toBe(solved.gameEvents);
  });

  test("are a new list for every input that ran, also an empty one", () => {
    const first = run(terminal(), "pwd");
    const second = run(first, "pwd");
    expect(second.gameEvents).toEqual([]);
    expect(second.gameEvents).not.toBe(first.gameEvents);
  });

  test("stay the same list for every change that runs no input", () => {
    const solved = run(terminal(), "cd /var/log");
    const { gameEvents } = solved;
    const changes: ((state: TerminalState) => TerminalState)[] = [
      (state) => insertText(state, 'echo "', COLUMNS),
      (state) => submit(state, COLUMNS),
      (state) => insertText(state, "x", COLUMNS),
      (state) => pressTab(state, COLUMNS),
      (state) => historyUp(state),
      (state) => interrupt(state),
      (state) => clearScreen(state),
    ];
    let state = solved;
    for (const change of changes) {
      state = change(state);
      expect(state.gameEvents).toBe(gameEvents);
    }
  });
});

describe("the output of the last input", () => {
  test("is empty before the first input", () => {
    expect(terminal().output).toBe("");
  });

  test("is what the input that ran last wrote, as the rules see it", () => {
    const listed = run(terminal(), "cat notes.txt; cat nothing");
    expect(listed.output).toBe("hello\ncat: nothing: No such file or directory\n");
    expect(run(listed, "cd").output).toBe("");
  });

  test("stays while an input is incomplete or interrupted", () => {
    const listed = run(terminal(), "cat notes.txt");
    const waiting = run(listed, 'echo "');
    expect(waiting.output).toBe("hello\n");
    expect(interrupt(waiting).output).toBe("hello\n");
  });
});

describe("the game commands", () => {
  test("help shows its overview and descriptions as lines of the game", () => {
    const state = run(terminal(), "echo -n partial; help; help ls vi");
    expect(screenText(state)).toEqual([
      "alice@desk:~$ echo -n partial; help; help ls vi",
      "partial",
      "[help]",
      "[help-topic]",
      "[help-unknown]",
    ]);
    expect(
      state.screen.lines.slice(3).map((line) => (line.kind === "game" ? line.message : line)),
    ).toEqual([
      { kind: "help-topic", topic: "ls" },
      { kind: "help-unknown", topic: "vi" },
    ]);
  });

  test("hint shows the hints after the ones seen, then that there are no more", () => {
    const state = submit(insertText(terminal(), "hint; hint; hint", COLUMNS), COLUMNS, 1);
    expect(screenText(state).slice(1)).toEqual(["[hint 2]", "[hint 3]", "[no-more-hints]"]);
    expect(state.gameEvents).toEqual([
      { kind: "hint-requested" },
      { kind: "hint-requested" },
      { kind: "hint-requested" },
    ]);
  });

  test("hint starts with the first hint when none was seen", () => {
    expect(screenText(run(terminal(), "hint")).slice(1)).toEqual(["[hint 1]"]);
  });
});

describe("clearing the screen", () => {
  test("clear empties the screen and the scrollback", () => {
    let state = run(terminal(), "pwd");
    state = run(state, "clear");
    expect(state.screen.lines).toEqual([]);
    expect(state.screen.pageStart).toBe(0);
    expect(run(state, "pwd").screen.lines[0]?.id).toBe(state.screen.nextId);
  });

  test("clear -x starts a new page and keeps the scrollback", () => {
    let state = run(terminal(), "pwd");
    state = run(state, "clear -x");
    expect(scrollbackLines(state.screen).map(lineText)).toEqual([
      "alice@desk:~$ pwd",
      "/home/alice",
      "alice@desk:~$ clear -x",
    ]);
    expect(pageLines(state.screen)).toEqual([]);
    state = run(state, "whoami");
    expect(pageLines(state.screen).map(lineText)).toEqual(["alice@desk:~$ whoami", "alice"]);
  });

  test("Ctrl+L starts a new page and keeps the input line", () => {
    let state = run(terminal(), "pwd");
    state = insertText(state, "ls", COLUMNS);
    state = clearScreen(state);
    expect(state.screen.pageStart).toBe(2);
    expect(pageLines(state.screen)).toEqual([]);
    expect(shownLine(state)).toBe("alice@desk:~$ ls| ");
  });

  test("Ctrl+L moves a partial line into the scrollback", () => {
    const state = clearScreen(run(terminal(), "echo -n foo"));
    expect(scrollbackLines(state.screen).map(lineText)).toEqual([
      "alice@desk:~$ echo -n foo",
      "foo",
    ]);
    expect(shownLine(state)).toBe("alice@desk:~$ | ");
  });
});

describe("the scrollback", () => {
  test("keeps the newest lines up to its limit", () => {
    const state = run(terminal(), "cat /var/log/long.log");
    expect(state.screen.lines).toHaveLength(SCROLLBACK_LINES);
    expect(state.screen.lines[0]?.id).toBe(51);
    expect(state.screen.nextId).toBe(SCROLLBACK_LINES + 51);
  });

  test("moves the page start back when old lines are dropped", () => {
    let state = run(terminal(), "pwd");
    state = clearScreen(state);
    expect(state.screen.pageStart).toBe(2);
    state = run(state, "cat /var/log/long.log");
    expect(state.screen.pageStart).toBe(0);
    state = clearScreen(state);
    state = run(state, "pwd");
    state = run(state, "cat /var/log/long.log");
    expect(state.screen.pageStart).toBe(0);
    state = clearScreen(state);
    state = run(state, "pwd");
    expect(state.screen.pageStart).toBe(SCROLLBACK_LINES - 2);
  });
});

describe("Ctrl+C", () => {
  test("echoes ^C, drops the line and sets the exit status to 130", () => {
    let state = interrupt(insertText(terminal(), "ls -l", COLUMNS));
    expect(screenText(state)).toEqual(["alice@desk:~$ ls -l^C"]);
    expect(state).toMatchObject({ line: "", cursor: 0 });
    expect(state.time).toBe(START_TIME);
    state = run(state, "echo $?");
    expect(screenText(state).at(-1)).toBe("130");
    expect(state.session.shell.history.entries.map((entry) => entry.line)).toEqual(["echo $?"]);
  });

  test("drops an incomplete input", () => {
    let state = run(terminal(), 'echo "a');
    state = interrupt(insertText(state, "b", COLUMNS));
    expect(screenText(state)).toEqual(['alice@desk:~$ echo "a', "> b^C"]);
    expect(state.pending).toBeUndefined();
    expect(shownLine(state)).toBe("alice@desk:~$ | ");
  });

  test("leaves the history and starts the next line at the new line", () => {
    let state = run(run(terminal(), "pwd"), "whoami");
    state = interrupt(historyUp(state));
    expect(screenText(state).at(-1)).toBe("alice@desk:~$ whoami^C");
    expect(historyUp(state).line).toBe("whoami");
  });
});

describe("history keys", () => {
  test("Up and Down walk through the history", () => {
    let state = run(run(terminal(), "pwd"), "whoami");
    state = insertText(state, "ec", COLUMNS);
    state = historyUp(state);
    expect(state).toMatchObject({ line: "whoami", cursor: 6 });
    state = historyUp(state);
    expect(state.line).toBe("pwd");
    expect(historyUp(state).line).toBe("pwd");
    state = historyDown(historyDown(state));
    expect(state).toMatchObject({ line: "ec", cursor: 2 });
  });

  test("Enter on an edited entry runs the edit and restores the entry", () => {
    let state = run(terminal(), "echo one");
    state = insertText(historyUp(state), "s", COLUMNS);
    state = submit(state, COLUMNS);
    expect(screenText(state).at(-1)).toBe("ones");
    expect(state.session.shell.history.entries.map((entry) => entry.line)).toEqual([
      "echo one",
      "echo ones",
    ]);
  });
});

describe("Tab", () => {
  test("completes a single match", () => {
    const state = pressTab(insertText(terminal(), "cd pro", COLUMNS), COLUMNS);
    expect(state).toMatchObject({ line: "cd projects/", cursor: 12, tabUnchanged: false });
  });

  test("lists the matches on a second Tab that follows a Tab without a change", () => {
    let state = pressTab(insertText(terminal(), "mk", COLUMNS), COLUMNS);
    expect(state).toMatchObject({ line: "mk", tabUnchanged: true });
    expect(state.screen.lines).toEqual([]);
    state = pressTab(state, COLUMNS);
    expect(screenText(state)).toEqual(["alice@desk:~$ mk", "mkdir   mktemp  "]);
    expect(shownLine(state)).toBe("alice@desk:~$ mk| ");
    expect(screenText(pressTab(state, COLUMNS))).toHaveLength(4);
  });

  test("does not list after a Tab that changed the line", () => {
    let state = pressTab(insertText(terminal(), "ls /many/", COLUMNS), COLUMNS);
    expect(state).toMatchObject({ line: "ls /many/f", tabUnchanged: false });
    state = pressTab(state, COLUMNS);
    expect(state).toMatchObject({ line: "ls /many/f", tabUnchanged: true });
    expect(state.screen.lines).toEqual([]);
  });

  test("lists nothing when nothing matches", () => {
    let state = pressTab(insertText(terminal(), "ls zz", COLUMNS), COLUMNS);
    state = pressTab(state, COLUMNS);
    expect(state.screen.lines).toEqual([]);
    expect(state.line).toBe("ls zz");
  });

  test("lays out the list for the terminal's width", () => {
    let state = insertText(terminal(), "mk", COLUMNS);
    state = pressTab(pressTab(state, 10), 10);
    expect(screenText(state).slice(1)).toEqual(["mkdir", "mktemp"]);
  });

  test("forgets the Tab after any other key", () => {
    let state = pressTab(insertText(terminal(), "mk", COLUMNS), COLUMNS);
    state = moveToEnd(state);
    expect(state.tabUnchanged).toBe(false);
    expect(pressTab(state, COLUMNS).screen.lines).toEqual([]);
  });
});

describe("readline's question before a long list", () => {
  function asking(): TerminalState {
    let state = insertText(terminal(), "ls /many/f", COLUMNS);
    state = pressTab(pressTab(state, COLUMNS), COLUMNS);
    return state;
  }

  test("asks before it lists many matches", () => {
    const state = asking();
    expect(state.question?.text).toBe(`Display all ${String(MANY_FILES)} possibilities? (y or n)`);
    expect(screenText(state)).toEqual(["alice@desk:~$ ls /many/f"]);
    expect(shownLine(state)).toBe(`Display all ${String(MANY_FILES)} possibilities? (y or n)| `);
  });

  test.each(["y", "Y", " "])("lists them after %j", (answer) => {
    const state = insertText(asking(), answer, COLUMNS);
    expect(state.question).toBeUndefined();
    const lines = screenText(state);
    expect(lines[1]).toBe(`Display all ${String(MANY_FILES)} possibilities? (y or n)`);
    expect(lines[2]?.startsWith("f000")).toBe(true);
    expect(lines.join("\n")).toContain(`f${String(MANY_FILES - 1)}`);
    expect(shownLine(state)).toBe("alice@desk:~$ ls /many/f| ");
  });

  test.each(["n", "N"])("does not list them after %j", (answer) => {
    const state = insertText(asking(), answer, COLUMNS);
    expect(state.question).toBeUndefined();
    expect(screenText(state)).toHaveLength(2);
    expect(shownLine(state)).toBe("alice@desk:~$ ls /many/f| ");
  });

  test("takes Backspace as no", () => {
    const state = deleteBackward(asking(), COLUMNS);
    expect(state.question).toBeUndefined();
    expect(state.line).toBe("ls /many/f");
  });

  test("waits on other keys", () => {
    const state = asking();
    expect(insertText(state, "x", COLUMNS)).toBe(state);
    for (const key of [
      submit,
      pressTab,
      (current: TerminalState) => clearScreen(current),
      (current: TerminalState) => moveLeft(current),
      (current: TerminalState) => moveToStart(current),
      (current: TerminalState) => deleteForward(current),
      (current: TerminalState) => historyUp(current),
      (current: TerminalState) => historyDown(current),
    ]) {
      expect(key(state, COLUMNS)).toBe(state);
    }
  });

  test("types the rest of a paste after the answer", () => {
    const state = insertText(asking(), "xn0", COLUMNS);
    expect(state.question).toBeUndefined();
    expect(state.line).toBe("ls /many/f0");
  });

  test("Ctrl+C ends the question @differential", () => {
    const state = interrupt(asking());
    expect(state.question).toBeUndefined();
    expect(screenText(state).at(-1)).toBe(
      `Display all ${String(MANY_FILES)} possibilities? (y or n)^C`,
    );
    expect(shownLine(state)).toBe("alice@desk:~$ | ");
  });
});

describe("visibleText", () => {
  test("keeps text, tabs and line breaks", () => {
    expect(visibleText("a\tb\nc äö 😀")).toBe("a\tb\nc äö 😀");
  });

  test("drops the bell and shows other controls in caret notation", () => {
    expect(visibleText("a\u0007b")).toBe("ab");
    expect(visibleText("\u001b[2J\r\u0000\u007f")).toBe("^[[2J^M^@^?");
  });
});

describe("full-screen programs (ADR 0149)", () => {
  const SIZE = { rows: 5, columns: COLUMNS };

  test("less opens the pager, and the output after it waits until the player quits", () => {
    const state = run(terminal(), "echo before; less /var/log/syslog; echo after");
    expect(screenText(state).slice(-1)).toEqual(["before"]);
    expect(state.program?.pager.files).toEqual([{ name: "/var/log/syslog", text: "disk full\n" }]);
    expect(state.program?.rest).toEqual([{ kind: "output", stream: "stdout", text: "after\n" }]);

    const quit = programKey(state, "q", SIZE);
    expect(quit.program).toBeUndefined();
    expect(screenText(quit).slice(-2)).toEqual(["before", "after"]);
  });

  test("passes other keys to the pager and keeps the state for keys that change nothing", () => {
    const state = run(terminal(), "less /var/log/long.log");
    const moved = programKey(state, " ", SIZE);
    expect(moved.program?.pager.top).toBe(4);
    expect(programKey(moved, "x", SIZE)).toBe(moved);
  });

  test("starts the next program of the input after the first one quits", () => {
    const state = run(terminal(), "less /var/log/syslog; less ~/notes.txt");
    const second = programKey(state, "q", SIZE);
    expect(second.program?.pager.files).toEqual([
      { name: "/home/alice/notes.txt", text: "hello\n" },
    ]);
    expect(programKey(second, "q", SIZE).program).toBeUndefined();
  });

  test("changes nothing without a program", () => {
    const state = terminal();
    expect(programKey(state, "q", SIZE)).toBe(state);
  });

  test("continues the hints after the program", () => {
    const state = run(terminal(), "hint; less /var/log/syslog; hint");
    expect(state.program?.hintsShown).toBe(1);
    expect(screenText(programKey(state, "q", SIZE)).slice(-2)).toEqual(["[hint 1]", "[hint 2]"]);
  });
});

describe("the playground (ADR 0166)", () => {
  test("runs inputs in the playground's world without game events", () => {
    const state = run(playgroundTerminal(), "cat practice/notes.txt; cd /var/log");
    expect(screenText(state)).toEqual([
      "alice@desk:~$ cat practice/notes.txt; cd /var/log",
      "practice",
    ]);
    expect(state.gameEvents).toEqual([]);
    expect(state.time).toBe(START_TIME + TIME_PER_INPUT);
    expect(isPlaygroundSession(state.session)).toBe(true);
    expect(state.session.commandsUsed).toEqual(["cat", "cd"]);
  });

  test("gives every input that runs a list of its own, also an empty one", () => {
    const first = run(playgroundTerminal(), "pwd");
    expect(run(first, "pwd").gameEvents).not.toBe(first.gameEvents);
  });

  test("keeps the playground session across an input that needs another line", () => {
    const state = run(playgroundTerminal(), "echo 'open");
    expect(state.pending).toBe("echo 'open");
    expect(isPlaygroundSession(state.session)).toBe(true);
    expect(screenText(run(state, "quote'")).slice(-2)).toEqual(["open", "quote"]);
  });

  test("hint says that the playground has no hints, also after a program", () => {
    const state = run(playgroundTerminal(), "hint; less practice/notes.txt; hint");
    expect(screenText(state).slice(1)).toEqual(["[no-hints]"]);
    expect(state.gameEvents).toEqual([]);
    const quit = programKey(state, "q", { rows: 5, columns: COLUMNS });
    expect(screenText(quit).slice(1)).toEqual(["[no-hints]", "[no-hints]"]);
  });

  test("a level's terminal is no playground", () => {
    expect(isPlaygroundSession(terminal().session)).toBe(false);
  });
});

describe("levelSessionOf", () => {
  test("gives the level session of a level's terminal", () => {
    const state = terminal();
    expect(levelSessionOf(state)).toBe(state.session);
  });

  test("throws for the playground's terminal", () => {
    expect(() => levelSessionOf(playgroundTerminal())).toThrow(
      "The terminal plays the playground, not a level.",
    );
  });
});

describe("the editor of nano (ADR 0195)", () => {
  const SIZE = { rows: 24, columns: COLUMNS };
  const key = (state: TerminalState, ...keys: string[]) =>
    keys.reduce((current, name) => editInTerminal(current, { key: name }, SIZE), state);
  const type = (state: TerminalState, text: string) => editInTerminal(state, { text }, SIZE);

  test("covers the terminal, takes keys and text, and ends with the input", () => {
    const waiting = run(terminal(), "nano notes.txt; echo done");
    expect(openedEditor(waiting)).toMatchObject({ name: "notes.txt", lines: ["hello", ""] });
    expect(screenText(waiting)).toEqual(["alice@desk:~$ nano notes.txt; echo done"]);
    const typed = type(waiting, "a\r\nb ");
    expect(openedEditor(typed)?.lines).toEqual(["a", "b hello", ""]);
    const saved = key(typed, "^S");
    expect(openedEditor(saved)).toMatchObject({ isModified: false, lines: ["a", "b hello", ""] });
    const closed = key(saved, "^X");
    expect(openedEditor(closed)).toBeUndefined();
    expect(screenText(closed).at(-1)).toBe("done");
    expect(screenText(run(closed, "cat notes.txt")).slice(-2)).toEqual(["a", "b hello"]);
  });

  test("the input's text before nano shows once", () => {
    const state = key(type(run(terminal(), "echo first; nano x; echo last"), "y"), "^S", "^X");
    expect(screenText(state)).toEqual([
      "alice@desk:~$ echo first; nano x; echo last",
      "first",
      "last",
    ]);
  });

  test("a second nano in the same input opens its own file", () => {
    const second = key(run(terminal(), "nano a; nano notes.txt"), "^X");
    expect(openedEditor(second)).toMatchObject({ name: "notes.txt", cutText: "" });
    expect(openedEditor(key(second, "^X"))).toBeUndefined();
  });

  test("the rules are checked when nano closes", () => {
    const saved = key(type(run(terminal(), "cd /var/log; nano ~/x"), "y"), "^S");
    expect(saved.gameEvents).toEqual([]);
    expect(key(saved, "^X").gameEvents).toEqual([{ kind: "solved" }]);
  });

  test("keys do nothing while no editor is open", () => {
    const state = terminal();
    expect(key(state, "^X")).toBe(state);
    const reading = run(state, "read x");
    expect(openedEditor(reading)).toBeUndefined();
    expect(type(reading, "x")).toBe(reading);
  });
});
