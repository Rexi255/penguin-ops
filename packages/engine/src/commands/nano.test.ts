// Tests of `nano` as a command (ADR 0195): which files it opens, what it says about them, and what
// a save does. nano's messages come from its source, not from a real nano 8.4 (`@differential`).
import { describe, expect, test } from "vitest";

import { createGameClock } from "../clock";
import { createCommandLookup } from "../command-registry";
import { answerEditor, type EditorState, openEditor } from "../editor";
import { press, statusText } from "../editor-testing";
import { runScript, type ScriptResult, type TypedInput } from "../interpreter";
import { parse } from "../parser";
import { createSession } from "../session";
import type { NodeSpec } from "../world-builder";
import { cat, COMMANDS } from ".";
import { statPath } from "./file-details";
import { TEST_TIME, testShell, testWorld } from "./test-shell";

const FILES: Readonly<Record<string, NodeSpec>> = {
  "/home/alice/a.txt": "one\ntwo\n",
  "/home/alice/b.txt": "three",
  "/home/alice/docs/": {},
  "/home/alice/locked.txt": { content: "x\n", mode: 0o444 },
  "/home/alice/secret.txt": { content: "x\n", mode: 0o000 },
  "/home/alice/closed/": { mode: 0o000 },
  "/etc/motd": "hello\n",
};

/** What one input with the editor did. */
interface Played {
  readonly result: ScriptResult;
  readonly editor: EditorState | undefined;
  /** The message of the status bar after every answer of the command. */
  readonly messages: readonly string[];
}

/**
 * Runs `input` as `user`. Whenever the editor waits, it gets the next of `turns`, whose last key
 * is one that saves or closes; the last turn may leave the editor open.
 */
function play(input: string, turns: readonly string[] = [], user = "alice"): Played {
  const world = testWorld(FILES);
  const session = createSession(world, "ws01", user);
  const parsed = parse(input);
  if (!parsed.ok) {
    throw new Error(`test input does not parse: ${input}`);
  }
  const clock = createGameClock(TEST_TIME);
  const typed: TypedInput[] = [];
  const left = [...turns];
  const messages: string[] = [];
  let editor: EditorState | undefined;
  for (;;) {
    const commands = createCommandLookup(COMMANDS);
    const terminal = { columns: 80 };
    const result = runScript({
      world,
      session,
      script: parsed.script,
      commands,
      clock,
      terminal,
      typed,
    });
    const { waiting } = result;
    if (waiting?.kind !== "editor") {
      return { result, editor, messages };
    }
    const { opening, reply } = waiting.session;
    editor =
      editor === undefined || reply === undefined
        ? openEditor(opening, editor)
        : answerEditor(editor, reply);
    messages.push(statusText(editor));
    let request;
    while (request === undefined) {
      const keys = left.shift();
      if (keys === undefined) {
        return { result, editor, messages };
      }
      ({ state: editor, request } = press(editor, keys));
    }
    typed.push({ kind: "editor", request });
  }
}

/** The text of `path` in the world after an input, or why it has none. */
function textOf({ result }: Played, path: string): string {
  const root = createSession(result.world, "ws01", "root");
  const { out, err } = testShell([cat])(`cat ${path}`, { session: root, world: result.world });
  return out + err;
}

function output({ result }: Played): string {
  return result.events.map((event) => (event.kind === "output" ? event.text : "")).join("");
}

describe("opening @differential", () => {
  test.each([
    ["nano", "[ Welcome to nano.  For basic help, type Ctrl+G. ]", ""],
    ["nano a.txt", "[ Read 2 lines ]", "a.txt"],
    ["nano b.txt", "[ Read 1 line ]", "b.txt"],
    ["nano new.txt", "[ New File ]", "new.txt"],
    ["nano docs", '[ "docs" is a directory ]', ""],
    ["nano /dev/null", '[ "/dev/null" is a device file ]', ""],
    ["nano nowhere/x", "[ Directory 'nowhere' does not exist ]", "nowhere/x"],
    ["nano a.txt/x", "[ Path 'a.txt' is not a directory ]", "a.txt/x"],
    ["nano closed/x", "[ Path 'closed' is not accessible ]", "closed/x"],
    ["nano secret.txt", "[ Error reading secret.txt: Permission denied ]", ""],
    ["nano locked.txt", "[ File 'locked.txt' is unwritable ]", "locked.txt"],
    ["nano /etc/motd", "[ File '/etc/motd' is unwritable ]", "/etc/motd"],
    ["nano +x a.txt", "[ Invalid line or column number ]", "a.txt"],
  ])("%s", (input, message, name) => {
    const { messages, editor } = play(input);
    expect(messages).toEqual([message]);
    expect(editor?.name).toBe(name);
  });

  test("+LINE,COLUMN sets the cursor, + alone goes to the end, -l shows numbers", () => {
    expect(play("nano +2,3 a.txt").editor).toMatchObject({ y: 1, x: 2 });
    expect(play("nano + a.txt").editor).toMatchObject({ y: 2, x: 0 });
    expect(play("nano -l a.txt").editor).toMatchObject({ lineNumbers: true });
    expect(play("nano +2").editor).toMatchObject({ name: "+2" });
  });
});

describe("saving @differential", () => {
  test("writes the text and stays open until ^X", () => {
    const played = play("nano a.txt; echo done", ["zero <^O><Enter>", "<^X>"]);
    expect(played.messages).toEqual(["[ Read 2 lines ]", "[ Wrote 2 lines ]"]);
    expect(textOf(played, "/home/alice/a.txt")).toBe("zero one\ntwo\n");
    expect(output(played)).toBe("done\n");
    expect(played.result.session.exitStatus).toBe(0);
  });

  test("^X, y and Enter save and close; a file without a last line break gets one", () => {
    const played = play("nano b.txt", ["<End>!<^X>y<Enter>"]);
    expect(textOf(played, "/home/alice/b.txt")).toBe("three!\n");
    expect(played.result.waiting).toBeUndefined();
  });

  test("closing without saving changes nothing", () => {
    expect(textOf(play("nano a.txt", ["x<^X>n"]), "/home/alice/a.txt")).toBe("one\ntwo\n");
    expect(textOf(play("nano new.txt", ["<^X>"]), "/home/alice/new.txt")).toContain("No such file");
  });

  test("an interrupted run keeps nothing of a save that is not finished", () => {
    const played = play("nano a.txt", ["x"]);
    expect(played.result.waiting?.kind).toBe("editor");
    expect(played.result.session.exitStatus).toBe(130);
  });

  test("the new file belongs to the user", () => {
    const { result } = play("nano new.txt", ["x<^S>", "<^X>"]);
    const found = statPath(result.world, result.session, "new.txt");
    expect(found.ok && found.node).toMatchObject({ owner: 1000, mode: 0o664 });
  });

  test("a file that the user must not write stays, and nano stays open", () => {
    const played = play("nano /etc/motd", ["x<^X>y<Enter>", "<^X>n"]);
    expect(played.messages.at(-1)).toBe("[ Error writing /etc/motd: Permission denied ]");
    expect(textOf(played, "/etc/motd")).toBe("hello\n");
    expect(textOf(play("sudo nano /etc/motd", ["x<^S>", "<^X>"], "root"), "/etc/motd")).toBe(
      "xhello\n",
    );
  });

  test("another name needs a yes, and an existing file another one", () => {
    const renamed = play("nano a.txt", ["<^O>.bak<Enter>", "y", "<^X>"]);
    expect(renamed.messages[1]).toBe("Save file under DIFFERENT NAME?");
    expect(renamed.editor?.name).toBe("a.txt.bak");
    expect(textOf(renamed, "/home/alice/a.txt.bak")).toBe("one\ntwo\n");
    const replaced = play("nano a.txt", ["<^O><^K>b.txt<Enter>", "yy", "<^X>"]);
    expect(textOf(replaced, "/home/alice/b.txt")).toBe("one\ntwo\n");
  });

  test("a new buffer takes a new name at once, and asks before it replaces a file", () => {
    const named = play("nano", ["hi<^O>~/hi.txt<Enter>", "<^X>"]);
    expect(named.messages.at(-1)).toBe("[ Wrote 1 line ]");
    expect(textOf(named, "/home/alice/hi.txt")).toBe("hi\n");
    const existing = play("nano", ["hi<^O>a.txt<Enter>"]);
    expect(existing.messages.at(-1)).toBe('File "a.txt" exists; OVERWRITE?');
  });

  test("the same file under another path is no other name", () => {
    const played = play("nano a.txt", ["x<^O><^K>/home/alice/a.txt<Enter>", "<^X>"]);
    expect(played.messages.at(-1)).toBe("[ Wrote 2 lines ]");
    const root = play("nano /new", ["x<^O><^K>//new<Enter>", "<^X>"], "root");
    expect(root.messages.at(-1)).toBe("[ Wrote 1 line ]");
    const lost = play("nano nowhere/x", ["x<^S>", "<^X>n"]);
    expect(lost.messages.at(-1)).toBe("[ Error writing nowhere/x: No such file or directory ]");
  });
});

describe("the output around nano", () => {
  test("is an event of its own before and after it, so that the terminal shows both", () => {
    const { result } = play("echo first; nano x; echo last", ["<^X>"]);
    expect(result.events).toMatchObject([{ text: "first\n" }, { text: "last\n" }]);
  });
});

describe("several files @differential", () => {
  test("open one after the other and share the cut text", () => {
    const played = play("nano a.txt docs b.txt", ["<^K><^X>n", "<^U><^X>y<Enter>"]);
    expect(played.messages).toEqual(["[ a.txt -- 2 lines ]", "[ b.txt -- 1 line ]"]);
    expect(textOf(played, "/home/alice/b.txt")).toBe("one\nthree\n");
  });

  test("a problem of a file shows instead of its name", () => {
    expect(play("nano /etc/motd new.txt").messages).toEqual(["[ File '/etc/motd' is unwritable ]"]);
  });

  test("a second nano starts anew", () => {
    const played = play("nano a.txt; nano b.txt", ["<^K><^X>n", "<^U>"]);
    expect(played.editor?.name).toBe("b.txt");
    expect(played.editor?.cutText).toBe("");
  });
});

describe("without the editor", () => {
  const run = testShell(COMMANDS, FILES);

  test("nano needs the terminal as its input", () => {
    expect(run("echo x | nano a.txt")).toMatchObject({
      err: "Standard input is not a terminal\n",
      status: 1,
    });
  });

  test("the game says what it does not simulate", () => {
    const notSimulated = { key: "option-not-simulated" };
    expect(run("nano a.txt").notice).toMatchObject({ key: "terminal-input-not-simulated" });
    expect(run("nano -").notice).toMatchObject({ ...notSimulated, option: "-" });
    expect(run("nano -v a.txt").notice).toMatchObject({ ...notSimulated, option: "-v" });
    expect(play("nano a.txt | cat").result.events).toMatchObject([
      { kind: "notice", notice: { key: "screen-output-not-simulated" } },
    ]);
  });

  test("an unknown option is an error", () => {
    expect(run("nano --wrong")).toMatchObject({
      err: "nano: unrecognized option '--wrong'\nType 'nano -h' for a list of available options.\n",
      status: 1,
    });
  });

  test("lines and the editor do not mix", () => {
    const world = testWorld(FILES);
    const typing = (input: string, typed: TypedInput) => () => {
      const parsed = parse(input);
      if (!parsed.ok) {
        throw new Error("no input");
      }
      return runScript({
        world,
        session: createSession(world, "ws01", "alice"),
        script: parsed.script,
        commands: createCommandLookup(COMMANDS),
        clock: createGameClock(TEST_TIME),
        terminal: { columns: 80 },
        typed: [typed],
      });
    };
    expect(typing("nano", { kind: "end" })).toThrow("the editor takes no lines");
    expect(typing("read x", { kind: "editor", request: { kind: "close" } })).toThrow(
      "the editor is not open",
    );
  });
});
