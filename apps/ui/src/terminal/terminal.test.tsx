// @vitest-environment jsdom
// Tests of the terminal component in both languages: it draws the prompt, the screen and the
// cursor, runs what the player types, and maps the keys of bash to the terminal model; keys it
// does not own (Esc, F-keys, Shift+Tab, paste) stay with the browser and the game screen.
import { MANDATORY_LANGUAGES, type MandatoryLanguage } from "@penguin-ops/content";
import { createGameClock, MAX_TEXT_LENGTH, openEditor } from "@penguin-ops/engine";
import {
  COMMAND_NAMES,
  GAME_START_TIME,
  type GameEvent,
  levelSetup,
  playgroundSetup,
  startLevel,
  startPlayground,
} from "@penguin-ops/gameplay";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import { loadTestContent } from "../content/test-content";
import { TextsProvider } from "../texts/texts-context";
import { createTexts } from "../texts/ui-texts";
import { Editor } from "./editor";
import { Terminal } from "./terminal";
import { ticketTexts } from "../tickets/ticket-texts";
import { createTerminal, insertText, submit, type TerminalState } from "./terminal-model";

const content = loadTestContent();

const NAMES: Readonly<
  Record<MandatoryLanguage, { output: string; input: string; notice: string }>
> = {
  en: {
    output: "Terminal output",
    input: "Command line",
    notice: "PenguinOps does not simulate the command vi yet, so the input stopped here.",
  },
  de: {
    output: "Terminalausgabe",
    input: "Befehlszeile",
    notice: "Den Befehl vi simuliert PenguinOps noch nicht, darum hat die Eingabe hier angehalten.",
  },
};

function renderTerminal(
  language: MandatoryLanguage = "en",
  levelId = "first-steps",
  hintsShown = 0,
) {
  const clock = createGameClock(GAME_START_TIME);
  const session = startLevel(levelSetup(content, levelId, language, "max"), clock);
  const onGameEvents = vi.fn<(events: readonly GameEvent[]) => void>();
  const onStateChange = vi.fn<(state: TerminalState) => void>();
  const { hints } = ticketTexts(content, levelId, language);
  const initialState = createTerminal(session, clock.now());
  const terminal = (shown: number) => (
    <TextsProvider texts={createTexts(content.uiCatalogs, language)}>
      <Terminal
        initialState={initialState}
        onGameEvents={onGameEvents}
        onStateChange={onStateChange}
        hints={hints}
        hintsShown={shown}
      />
    </TextsProvider>
  );
  const view = render(terminal(hintsShown));
  /** Draws the terminal again with another count of hints seen, as after F1. */
  const showHints = (shown: number) => {
    view.rerender(terminal(shown));
  };
  const input = screen.getByRole("textbox", { name: NAMES[language].input });
  input.focus();
  return {
    view,
    input,
    log: screen.getByRole("log", { name: NAMES[language].output }),
    onGameEvents,
    onStateChange,
    showHints,
  };
}

/** The finished lines and the input line as text, one entry per line. */
function lines(log: HTMLElement): string[] {
  return [...log.querySelectorAll(".terminal__line, .terminal__notice")].map(
    (line) => line.textContent,
  );
}

/** The input line with its prompt; the cursor's cell is part of it. */
function inputLine(log: HTMLElement): string {
  return lines(log).at(-1) ?? "";
}

function cursor(log: HTMLElement): string {
  return log.querySelector(".terminal__cursor")?.textContent ?? "";
}

afterEach(() => {
  cleanup();
  document.getSelection()?.removeAllRanges();
});

describe("Terminal", () => {
  test("reports what happened in the game after an input", async () => {
    const { onGameEvents } = renderTerminal();
    await userEvent.keyboard("cd welcome{Enter}");
    expect(onGameEvents).toHaveBeenCalledExactlyOnceWith([{ kind: "solved" }]);
  });

  test("reports the events of every input in order", async () => {
    const { onGameEvents } = renderTerminal("en", "switch-backup");
    await userEvent.keyboard("mv ~/network/switch-floor2.conf ~/backup/{Enter}");
    await userEvent.keyboard("mv ~/backup/switch-floor2.conf ~/network/{Enter}");
    await userEvent.keyboard("cp ~/network/switch-floor2.conf ~/backup/{Enter}");
    expect(onGameEvents.mock.calls).toEqual([
      [[{ kind: "tip", say: "tip-moved-config" }]],
      [[{ kind: "step-completed", step: "backup", say: "step-backup" }]],
    ]);
  });

  test("reports every new state", async () => {
    const { onStateChange, log } = renderTerminal();
    expect(onStateChange).not.toHaveBeenCalled();
    await userEvent.keyboard("pw");
    expect(onStateChange).toHaveBeenCalledTimes(2);
    const latest = onStateChange.mock.lastCall?.[0];
    expect(latest?.line).toBe("pw");
    expect(inputLine(log)).toContain("pw");
  });

  test("starts again from a state it reported", async () => {
    const { onStateChange, view } = renderTerminal();
    await userEvent.keyboard("cd welcome{Enter}ec");
    const kept = onStateChange.mock.lastCall?.[0];
    if (kept === undefined) {
      throw new Error("The terminal reported no state.");
    }
    view.unmount();
    render(
      <TextsProvider texts={createTexts(content.uiCatalogs, "en")}>
        <Terminal
          initialState={kept}
          onGameEvents={vi.fn()}
          hints={ticketTexts(content, "first-steps", "en").hints}
          hintsShown={0}
        />
      </TextsProvider>,
    );
    const log = screen.getByRole("log", { name: NAMES.en.output });
    expect(lines(log)).toContain("max@it-pc03:~$ cd welcome");
    expect(inputLine(log)).toContain("max@it-pc03:~/welcome$ ec");
  });

  test("reports nothing for inputs and keys after which nothing happened in the game", async () => {
    const { onGameEvents } = renderTerminal();
    await userEvent.keyboard("pwd{Enter}ls{Enter}{ArrowUp}echo 'a{Enter}b'{Enter}");
    await userEvent.keyboard("cd wel{Tab}{Control>}c{/Control}{Control>}l{/Control}");
    expect(onGameEvents).not.toHaveBeenCalled();
  });

  test.each(MANDATORY_LANGUAGES)("shows the prompt and names its parts in %s", (language) => {
    const { log, input } = renderTerminal(language);
    expect(inputLine(log)).toBe("max@it-pc03:~$  ");
    expect(log.querySelector(".terminal__prompt-user")?.textContent).toBe("max@it-pc03");
    expect(log.querySelector(".terminal__prompt-directory")?.textContent).toBe("~");
    expect(input.closest(".terminal__cursor")).not.toBeNull();
  });

  test("runs what the player types and shows the output", async () => {
    const { log } = renderTerminal();
    await userEvent.keyboard("pwd{Enter}");
    expect(lines(log)).toEqual(["max@it-pc03:~$ pwd", "/home/max", "max@it-pc03:~$  "]);
    await userEvent.keyboard("cd welcome{Enter}");
    expect(inputLine(log)).toBe("max@it-pc03:~/welcome$  ");
  });

  test("edits the line with Backspace, Delete, the arrows, Home and End", async () => {
    const { log } = renderTerminal();
    await userEvent.keyboard("lx{Backspace}s -a");
    expect(inputLine(log)).toBe("max@it-pc03:~$ ls -a ");
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}{Delete}");
    expect(inputLine(log)).toBe("max@it-pc03:~$ ls a");
    expect(cursor(log)).toBe("a");
    await userEvent.keyboard("{Home}x{End}y{ArrowRight}");
    expect(inputLine(log)).toBe("max@it-pc03:~$ xls ay ");
  });

  test("moves to the start and the end with Ctrl+A and Ctrl+E", async () => {
    const { log } = renderTerminal();
    await userEvent.keyboard("pwd{Control>}a{/Control}x");
    expect(inputLine(log)).toBe("max@it-pc03:~$ xpwd");
    await userEvent.keyboard("{Control>}e{/Control}y");
    expect(inputLine(log)).toBe("max@it-pc03:~$ xpwdy ");
  });

  test("walks through the history with Up and Down", async () => {
    const { log } = renderTerminal();
    await userEvent.keyboard("pwd{Enter}whoami{Enter}{ArrowUp}{ArrowUp}");
    expect(inputLine(log)).toBe("max@it-pc03:~$ pwd ");
    await userEvent.keyboard("{ArrowDown}");
    expect(inputLine(log)).toBe("max@it-pc03:~$ whoami ");
  });

  test("completes with Tab and keeps the focus", async () => {
    const { log, input } = renderTerminal();
    await userEvent.keyboard("cd wel{Tab}");
    expect(inputLine(log)).toBe("max@it-pc03:~$ cd welcome/ ");
    expect(input).toBe(document.activeElement);
  });

  test("lists the matches on a second Tab", async () => {
    const { log } = renderTerminal();
    await userEvent.keyboard("mk{Tab}{Tab}");
    expect(lines(log)).toEqual(["max@it-pc03:~$ mk", "mkdir   mktemp  ", "max@it-pc03:~$ mk "]);
  });

  test("interrupts the line with Ctrl+C", async () => {
    const { log } = renderTerminal();
    await userEvent.keyboard("ls -l{Control>}c{/Control}");
    expect(lines(log)).toEqual(["max@it-pc03:~$ ls -l^C", "max@it-pc03:~$  "]);
    await userEvent.keyboard("echo $?{Enter}");
    expect(lines(log).at(-2)).toBe("130");
  });

  test("lets Ctrl+C copy selected text instead", () => {
    const { log, input } = renderTerminal();
    fireEvent.input(input, { target: { value: "pwd" } });
    fireEvent.keyDown(input, { key: "Enter" });
    const output = log.querySelector(".terminal__line");
    if (output === null) {
      throw new Error("the terminal shows no line");
    }
    document.getSelection()?.selectAllChildren(output);
    const notPrevented = fireEvent.keyDown(input, { key: "c", ctrlKey: true });
    expect(notPrevented).toBe(true);
    expect(lines(log).join("\n")).not.toContain("^C");
  });

  test("clears the screen with Ctrl+L and keeps the scrollback and the line", async () => {
    const { log } = renderTerminal();
    await userEvent.keyboard("pwd{Enter}ls{Control>}l{/Control}");
    const page = log.querySelector(".terminal__page");
    expect(page?.textContent).toBe("max@it-pc03:~$ ls ");
    expect(lines(log)).toEqual(["max@it-pc03:~$ pwd", "/home/max", "max@it-pc03:~$ ls "]);
  });

  test("ignores the readline keys the game does not simulate, so the app keeps them", () => {
    const { log, input } = renderTerminal();
    fireEvent.input(input, { target: { value: "ls" } });
    for (const letter of ["w", "r", "u", "d"]) {
      expect(fireEvent.keyDown(input, { key: letter, ctrlKey: true })).toBe(false);
    }
    expect(inputLine(log)).toBe("max@it-pc03:~$ ls ");
  });

  test("leaves Esc, the F-keys, Shift+Tab and Ctrl+V to the browser", () => {
    const { input } = renderTerminal();
    expect(fireEvent.keyDown(input, { key: "Escape" })).toBe(true);
    expect(fireEvent.keyDown(input, { key: "F1" })).toBe(true);
    expect(fireEvent.keyDown(input, { key: "Tab", shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(input, { key: "v", ctrlKey: true })).toBe(true);
  });

  test("types characters that AltGr makes on a German keyboard", () => {
    const { log, input } = renderTerminal();
    expect(fireEvent.keyDown(input, { key: "|", ctrlKey: true, altKey: true })).toBe(true);
    fireEvent.input(input, { target: { value: "|" } });
    expect(inputLine(log)).toBe("max@it-pc03:~$ | ");
    expect((input as HTMLTextAreaElement).value).toBe("");
  });

  test("waits for the end of a composition before it types", () => {
    const { log, input } = renderTerminal();
    fireEvent.compositionStart(input);
    fireEvent.input(input, { target: { value: "^" }, isComposing: true });
    expect(inputLine(log)).toBe("max@it-pc03:~$  ");
    expect(fireEvent.keyDown(input, { key: "Enter", isComposing: true })).toBe(true);
    fireEvent.input(input, { target: { value: "ê" }, isComposing: true });
    fireEvent.compositionEnd(input);
    expect(inputLine(log)).toBe("max@it-pc03:~$ ê ");
  });

  test("pastes text with line breaks into the line", async () => {
    const { log } = renderTerminal();
    await userEvent.paste("echo a\r\necho b");
    expect(lines(log)).toEqual(["max@it-pc03:~$ echo a\necho b "]);
    await userEvent.keyboard("{Enter}");
    expect(lines(log).slice(1, 3)).toEqual(["a", "b"]);
  });

  test.each(MANDATORY_LANGUAGES)("shows a game notice in %s", async (language) => {
    const { log } = renderTerminal(language);
    await userEvent.keyboard("vi{Enter}");
    const notice = log.querySelector(".terminal__notice");
    expect(notice?.textContent).toBe(NAMES[language].notice);
    expect(notice?.querySelector("svg.icon")).not.toBeNull();
    expect(notice?.querySelector("code")?.textContent).toBe("vi");
  });

  test("types into a running command, which Ctrl+D ends", async () => {
    const { log } = renderTerminal();
    await userEvent.keyboard("cat{Enter}hello{Enter}{Control>}d{/Control}");
    expect(log.textContent).toMatch(/\$ cathellohello.*\$ /u);
  });

  test("puts the focus back into the input line on a click", async () => {
    const { log, input } = renderTerminal();
    input.blur();
    await userEvent.click(log);
    expect(input).toBe(document.activeElement);
  });

  test("leaves the focus where it is while text is selected", () => {
    const { log, input } = renderTerminal();
    log.focus();
    document.getSelection()?.selectAllChildren(log);
    fireEvent.mouseUp(log, { button: 0 });
    expect(input).not.toBe(document.activeElement);
  });

  test("takes keys that reach the screen back into the input line", () => {
    const { log, input } = renderTerminal();
    log.focus();
    fireEvent.keyDown(log, { key: "Escape" });
    expect(input).toBe(document.activeElement);
  });

  test("scrolls with Shift+PageUp and Shift+PageDown", () => {
    const { log, input } = renderTerminal();
    expect(fireEvent.keyDown(input, { key: "PageUp", shiftKey: true })).toBe(false);
    expect(fireEvent.keyDown(input, { key: "PageDown", shiftKey: true })).toBe(false);
    expect(log.scrollTop).toBe(0);
    expect(inputLine(log)).toBe("max@it-pc03:~$  ");
  });
});

/** The game's lines as text, newest last. */
function gameLines(log: HTMLElement): string[] {
  return [...log.querySelectorAll(".terminal__game")].map((line) => line.textContent);
}

describe("the game commands", () => {
  test.each(MANDATORY_LANGUAGES)(
    "help shows the overview with every command in %s",
    async (language) => {
      const { log } = renderTerminal(language);
      await userEvent.keyboard("help{Enter}");
      const line = log.querySelector(".terminal__game");
      expect(line?.querySelector("svg.icon")).not.toBeNull();
      expect(line?.querySelectorAll("ul")).toHaveLength(2);
      const commands = [...(line?.querySelectorAll(".terminal__commands code") ?? [])];
      expect(commands.map((command) => command.textContent)).toEqual(COMMAND_NAMES);
      expect(inputLine(log)).toBe("max@it-pc03:~$  ");
    },
  );

  test("help NAME describes a command, or says that the game does not know it", async () => {
    const { log } = renderTerminal();
    await userEvent.keyboard("help pwd vi{Enter}");
    expect(gameLines(log)).toEqual([
      "pwd prints the working directory: where you are.",
      "PenguinOps does not know the command vi. help lists the commands you can use.",
    ]);
  });

  test("help in a pipe stops with a notice", async () => {
    const { log } = renderTerminal("de");
    await userEvent.keyboard("help | cat{Enter}");
    expect(log.querySelector(".terminal__notice")?.textContent).toBe(
      "help ist ein Spielbefehl: Sein Text erscheint nur im Terminal, nicht in einer Pipe oder " +
        "Datei, darum hat die Eingabe hier angehalten.",
    );
    expect(gameLines(log)).toEqual([]);
  });

  test("hint shows the next hints one by one and reports each", async () => {
    const { log, onGameEvents } = renderTerminal();
    await userEvent.keyboard("hint{Enter}hint; hint{Enter}");
    expect(gameLines(log)).toEqual([
      "Hint 1 of 3Your home directory contains a few folders. Which command lists them?",
      "Hint 2 of 3ls shows the folders in your home directory, and cd followed by a folder name " +
        "changes into it.",
      "Hint 3 of 3Type cd welcome.",
    ]);
    expect(onGameEvents.mock.calls).toEqual([
      [[{ kind: "hint-requested" }]],
      [[{ kind: "hint-requested" }, { kind: "hint-requested" }]],
    ]);
  });

  test("hint goes on after the hints shown with F1", async () => {
    const { log, showHints } = renderTerminal("de");
    showHints(2);
    await userEvent.keyboard("hint{Enter}hint{Enter}");
    expect(gameLines(log)).toEqual([
      "Hinweis 3 von 3Tippe cd welcome.",
      "Du hast alle drei Hinweise zu diesem Ticket gesehen. Sie bleiben im Tab Tickets.",
    ]);
  });

  test("hint with an argument gives bash's error and shows no hint", async () => {
    const { log, onGameEvents } = renderTerminal();
    await userEvent.keyboard("hint please{Enter}");
    expect(lines(log)).toContain("bash: hint: too many arguments");
    expect(gameLines(log)).toEqual([]);
    expect(onGameEvents).not.toHaveBeenCalled();
  });
});

describe("Terminal: full-screen programs (ADR 0149)", () => {
  test("shows the pager over the terminal, passes keys to it and shows the rest after q", async () => {
    const { log } = renderTerminal();
    await userEvent.keyboard("echo one two | less; echo after{Enter}");
    const pager = screen.getByRole("document", { name: "Pager screen" });
    expect(pager.querySelector(".pager__row")?.textContent).toBe("one two");
    expect(pager.querySelector(".pager__prompt")?.textContent.trim()).toBe("(END)");
    expect(log.classList.contains("terminal--program")).toBe(true);

    await userEvent.keyboard("/two{Enter}");
    expect(pager.querySelector(".pager__match")?.textContent).toBe("two");

    await userEvent.keyboard("q");
    expect(screen.queryByRole("document", { name: "Pager screen" })).toBeNull();
    expect(log.classList.contains("terminal--program")).toBe(false);
    expect(lines(log).at(-2)).toBe("after");
  });

  test("leaves Esc and the F-keys to the game while the pager runs", async () => {
    renderTerminal();
    await userEvent.keyboard("echo x | less{Enter}");
    const escape = fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    const f1 = fireEvent.keyDown(document.activeElement ?? document.body, { key: "F1" });
    expect(escape).toBe(true);
    expect(f1).toBe(true);
    expect(screen.getByRole("document", { name: "Pager screen" })).toBeDefined();
  });

  test("names the pager's screen in German", async () => {
    renderTerminal("de");
    await userEvent.keyboard("echo x | less{Enter}");
    expect(screen.getByRole("document", { name: "Pager-Bildschirm" })).toBeDefined();
  });

  test.each([
    ["en", "Pager screen", "PenguinOps cannot search with a pattern this complex yet."],
    ["de", "Pager-Bildschirm", "Mit einem so verschachtelten Suchmuster kann PenguinOps"],
  ] as const)(
    "shows the game notice for a search too complex for the matcher in %s (ADR 0171)",
    async (language, name, start) => {
      renderTerminal(language);
      await userEvent.keyboard("echo x | less{Enter}");
      // `{{` types a brace.
      await userEvent.keyboard("/(x{{1,1000}){{1,1000}{Enter}");
      const prompt = screen.getByRole("document", { name }).querySelector(".pager__prompt");
      expect(prompt?.textContent.trim().startsWith(start)).toBe(true);
      expect(prompt?.querySelector(".pager__message")).not.toBeNull();
      await userEvent.keyboard("j");
      expect(prompt?.textContent.trim()).toBe("(END)");
    },
  );
});

describe("Terminal: an input the game fails to run (ADR 0172)", () => {
  test.each([
    ["en", "Something went wrong inside PenguinOps, so this input did not run."],
    ["de", "In PenguinOps ist etwas schiefgegangen, darum ist diese Eingabe nicht gelaufen."],
  ] as const)("says so in the game's voice in %s", (language, start) => {
    const clock = createGameClock(GAME_START_TIME);
    const session = startLevel(levelSetup(content, "first-steps", language, "max"), clock);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // A terminal 0 columns wide makes the engine throw while it runs the input.
    const failed = submit(insertText(createTerminal(session, clock.now()), "ls", 80), 0);
    logged.mockRestore();
    render(
      <TextsProvider texts={createTexts(content.uiCatalogs, language)}>
        <Terminal initialState={failed} onGameEvents={vi.fn()} />
      </TextsProvider>,
    );
    const game = document.querySelector(".terminal__game");
    expect(game?.textContent.startsWith(start)).toBe(true);
  });
});

describe("the playground's terminal (ADR 0166)", () => {
  const NO_HINTS: Readonly<Record<MandatoryLanguage, string>> = {
    en: "There is no ticket here, so there are no hints either. Type help to see the commands you can try.",
    de: "Hier gibt es kein Ticket, also auch keine Hinweise. Mit help siehst du die Befehle, die du ausprobieren kannst.",
  };

  function renderPlayground(language: MandatoryLanguage) {
    const clock = createGameClock(GAME_START_TIME);
    const session = startPlayground(playgroundSetup(content, "max"), clock);
    const onGameEvents = vi.fn<(events: readonly GameEvent[]) => void>();
    render(
      <TextsProvider texts={createTexts(content.uiCatalogs, language)}>
        <Terminal initialState={createTerminal(session, clock.now())} onGameEvents={onGameEvents} />
      </TextsProvider>,
    );
    screen.getByRole("textbox", { name: NAMES[language].input }).focus();
    return { log: screen.getByRole("log", { name: NAMES[language].output }), onGameEvents };
  }

  test.each(MANDATORY_LANGUAGES)(
    "runs commands on the practice files and says in %s that there are no hints",
    async (language) => {
      const { log, onGameEvents } = renderPlayground(language);
      await userEvent.keyboard("cat practice/reports/report-q1.txt{Enter}hint{Enter}");
      expect(lines(log).slice(0, 2)).toEqual([
        "max@it-pc03:~$ cat practice/reports/report-q1.txt",
        "Quarter 1: 12 400 gnomes sold",
      ]);
      expect(gameLines(log)).toEqual([NO_HINTS[language]]);
      expect(onGameEvents).not.toHaveBeenCalled();
    },
  );
});

describe("the editor of nano (ADR 0195)", () => {
  const editor = () => screen.queryByRole("document", { name: "Editor nano" });
  const ctrl = (letter: string) => `{Control>}${letter}{/Control}`;

  test("writes a file with the keyboard and gives the terminal back", async () => {
    const { log, input } = renderTerminal();
    await userEvent.keyboard("nano notes.txt{Enter}");
    expect(editor()?.textContent).toContain("GNU nano 8.4");
    expect(editor()?.textContent).toContain("[ New File ]");
    expect(document.activeElement).toBe(input);
    await userEvent.keyboard(`Hello{Enter}Tux${ctrl("o")}`);
    expect(within(editor() ?? log).getByRole("status").textContent).toContain(
      "Write to File: notes.txt",
    );
    await userEvent.keyboard(`{Enter}${ctrl("x")}`);
    expect(editor()).toBeNull();
    await userEvent.keyboard("cat notes.txt{Enter}");
    expect(lines(log).slice(-3, -1)).toEqual(["Hello", "Tux"]);
  });

  test("pastes into the text", async () => {
    renderTerminal();
    await userEvent.keyboard("nano x{Enter}");
    await userEvent.paste("one\r\ntwo");
    expect(editor()?.textContent).toContain("two");
    expect(editor()?.textContent).toContain("Modified");
  });

  test("keeps the browser's keys away from nano, except those of the game", async () => {
    const { input } = renderTerminal();
    await userEvent.keyboard("nano x{Enter}");
    expect(fireEvent.keyDown(input, { key: "w", ctrlKey: true })).toBe(false);
    expect(fireEvent.keyDown(input, { key: "u", altKey: true })).toBe(false);
    expect(fireEvent.keyDown(input, { key: "Escape" })).toBe(true);
    expect(fireEvent.keyDown(input, { key: "F1" })).toBe(true);
    expect(fireEvent.keyDown(input, { key: "v", ctrlKey: true })).toBe(true);
  });

  test("Ctrl+C copies selected text and tells the position otherwise", async () => {
    const { input } = renderTerminal();
    await userEvent.keyboard("nano x{Enter}");
    const shown = editor();
    if (shown === null) {
      throw new Error("the editor is not open");
    }
    document.getSelection()?.selectAllChildren(shown);
    expect(fireEvent.keyDown(input, { key: "c", ctrlKey: true })).toBe(true);
    document.getSelection()?.removeAllRanges();
    expect(fireEvent.keyDown(input, { key: "c", ctrlKey: true })).toBe(false);
    expect(shown.textContent).toContain("line 1/1");
  });

  test.each<[MandatoryLanguage, string, string]>([
    ["en", "does not simulate the key ^T of nano", "^O saves"],
    ["de", "Die Taste ^T von nano", "^O speichert"],
  ])("the game's notices show in %s", async (language, notice, help) => {
    renderTerminal(language);
    await userEvent.keyboard(`nano x{Enter}${ctrl("t")}`);
    const status = within(editor() ?? document.body).getByRole("status");
    expect(status.textContent).toContain(notice);
    await userEvent.keyboard(ctrl("g"));
    expect(status.textContent).toContain(help);
  });

  test("says when a paste is too long for the game", async () => {
    renderTerminal();
    await userEvent.keyboard("nano x{Enter}");
    await userEvent.paste("x".repeat(MAX_TEXT_LENGTH + 1));
    expect(editor()?.textContent).toContain("more than a million characters");
  });

  test("a low terminal shows neither title nor shortcuts", () => {
    const state = openEditor({
      name: "x",
      text: "a\n",
      message: "Read 1 line",
      lineNumbers: false,
      isNextFile: false,
    });
    render(
      <TextsProvider texts={createTexts(content.uiCatalogs, "en")}>
        <Editor editor={state} size={{ rows: 2, columns: 40 }} />
      </TextsProvider>,
    );
    expect(editor()?.textContent).not.toContain("GNU nano");
    expect(editor()?.textContent).not.toContain("^G");
  });
});
