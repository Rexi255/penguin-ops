// Tests of the editor of `nano` (ADR 0195): keys, prompts, questions and messages. Their expected
// behaviour comes from nano's source; a real nano 8.4 has not confirmed it yet (`@differential`).
import { describe, expect, test } from "vitest";

import { answerEditor, editorKey, type EditorState, openEditor, typeInEditor } from "./editor";
import { opened, press, statusText, TEST_SIZE, textRows } from "./editor-testing";
import { MAX_TEXT_LENGTH } from "./limits";

/** The text after `keys`, with `|` at the cursor. */
function edited(text: string, keys: string): string {
  return shown(press(opened(text), keys).state);
}

function shown({ lines, y, x }: EditorState): string {
  const line = lines[y] ?? "";
  return lines.with(y, `${line.slice(0, x)}|${line.slice(x)}`).join("\n");
}

const TWENTY = Array.from({ length: 20 }, (_, index) => `line ${String(index + 1)}\n`).join("");

describe("typing @differential", () => {
  test("puts characters, tabs and line breaks at the cursor", () => {
    expect(edited("b\n", "a<Tab><Enter>c<^M>")).toBe("a\t\nc\n|b\n");
    expect(edited("", "<^I>x")).toBe("\tx|\n");
  });

  test("Backspace and Delete remove characters and join lines", () => {
    expect(edited("ab\ncd\n", "<End><Backspace>")).toBe("a|\ncd\n");
    expect(edited("ab\ncd\n", "<Down><^H>")).toBe("ab|cd\n");
    expect(edited("ab\ncd\n", "<Delete><End><^D>")).toBe("b|cd\n");
  });

  test("Backspace and Delete stop at the ends and keep the last line break", () => {
    expect(edited("ab\n", "<Backspace>")).toBe("|ab\n");
    expect(edited("ab\n", "<End><Delete>")).toBe("ab|\n");
    expect(edited("ab\n", "<Down><Backspace>")).toBe("ab|\n");
    expect(press(opened("ab\n"), "<Down><Backspace>").state.isModified).toBe(false);
  });

  test("a paste goes in at once, but not beyond the limit of the game", () => {
    const pasted = typeInEditor(opened("c\n"), "a\nb", TEST_SIZE).state;
    expect(shown(pasted)).toBe("a\nb|c\n");
    expect(shown(press(pasted, "<M-U>").state)).toBe("|c\n");
    const large = typeInEditor(opened(""), "x".repeat(MAX_TEXT_LENGTH + 1), TEST_SIZE).state;
    expect(large.notice).toEqual({ kind: "large-text" });
    expect(large.isModified).toBe(false);
  });

  test("typing nothing changes nothing", () => {
    const state = opened("a\n");
    expect(typeInEditor(state, "", TEST_SIZE)).toEqual({ state });
  });
});

describe("moving @differential", () => {
  test.each([
    ["<ArrowRight><ArrowRight><ArrowLeft>", "o|ne two\nx\nlonger\n"],
    ["<End>", "one two|\nx\nlonger\n"],
    ["<^E><^A>", "|one two\nx\nlonger\n"],
    ["<End><ArrowRight>", "one two\n|x\nlonger\n"],
    ["<^N><ArrowLeft>", "one two|\nx\nlonger\n"],
    ["<^ArrowRight>", "one |two\nx\nlonger\n"],
    ["<^ >", "one |two\nx\nlonger\n"],
    ["<End><M- >", "one |two\nx\nlonger\n"],
    ["<M-/>", "one two\nx\nlonger\n|"],
    ["<^End><^Home>", "|one two\nx\nlonger\n"],
    ["<^P>", "|one two\nx\nlonger\n"],
    ["<M-/><ArrowDown>", "one two\nx\nlonger\n|"],
  ])("%s", (keys, expected) => {
    expect(edited("one two\nx\nlonger\n", keys)).toBe(expected);
  });

  test("Up and Down try to keep the column", () => {
    expect(edited("one two\nx\nlonger\n", "<End><ArrowDown><ArrowDown>")).toBe(
      "one two\nx\nlonger|\n",
    );
    expect(edited("abcd\nx\nabcd\n", "<ArrowRight><ArrowRight><ArrowDown><ArrowDown>")).toBe(
      "abcd\nx\nab|cd\n",
    );
  });

  test("the text scrolls by single lines with the arrows", () => {
    const down = press(opened(TWENTY), "<ArrowDown>".repeat(8)).state;
    expect(textRows(down)[0]).toBe("line 2");
    expect(textRows(down)[7]).toBe("|line 9");
    const up = press(down, "<ArrowUp>".repeat(8)).state;
    expect(textRows(up)[0]).toBe("|line 1");
  });

  test("PageDown and PageUp move by the screen less two rows", () => {
    const down = press(opened(TWENTY), "<ArrowDown><PageDown>").state;
    expect(textRows(down).slice(0, 2)).toEqual(["line 7", "|line 8"]);
    expect(textRows(press(down, "<^Y>").state).slice(0, 2)).toEqual(["line 1", "|line 2"]);
    expect(textRows(press(down, "<PageUp><PageUp>").state)[0]).toBe("|line 1");
    const end = press(down, "<^V><^V><^V>").state;
    expect(textRows(end)).toEqual([...TWENTY.trimEnd().split("\n").slice(13), "| "]);
  });

  test("a very low terminal scrolls by one line", () => {
    const size = { rows: 2, columns: 80 };
    expect(textRows(press(opened(TWENTY), "<PageDown>", size).state, size)).toEqual(["|line 2"]);
  });
});

describe("cut, copy and paste @differential", () => {
  test("lines cut one after the other come back together", () => {
    expect(edited("a\nb\nc\n", "<^K><^K><ArrowDown><^U>")).toBe("c\na\nb\n|");
    expect(edited("a\nb\nc\n", "<^K><ArrowDown><^K><^U>")).toBe("b\nc\n|");
  });

  test("M-6 copies lines and goes down", () => {
    expect(edited("a\nb\nc\n", "<M-6><M-6><^U>")).toBe("a\nb\na\nb\n|c\n");
  });

  test("messages say when there is nothing to cut, copy or paste", () => {
    expect(statusText(press(opened(""), "<^K>").state)).toBe("[ Nothing was cut ]");
    expect(statusText(press(opened(""), "<M-6>").state)).toBe("[ Copied nothing ]");
    expect(statusText(press(opened(""), "<^U>").state)).toBe("[ Cutbuffer is empty ]");
  });
});

describe("undo and redo @differential", () => {
  test.each([
    ["ab<M-U>", "|x\ny\n", "Undid addition"],
    ["<Enter><M-U>", "|x\ny\n", "Undid line break"],
    ["<End><Backspace><M-U>", "x|\ny\n", "Undid deletion"],
    ["<End><Delete><M-U>", "x|\ny\n", "Undid line join"],
    ["<^K><^K><M-U>", "|x\ny\n", "Undid cut"],
    ["<^K><^U><M-U>", "|y\n", "Undid paste"],
    ["ab<M-U><M-E>", "ab|x\ny\n", "Redid addition"],
    ["ab<ArrowLeft>c<M-U>", "a|bx\ny\n", "Undid addition"],
    ["<M-U>", "|x\ny\n", "Nothing to undo"],
    ["a<M-E>", "a|x\ny\n", "Nothing to redo"],
    ["a<M-U>b<M-E>", "b|x\ny\n", "Nothing to redo"],
  ])("%s", (keys, text, message) => {
    const { state } = press(opened("x\ny\n"), keys);
    expect(shown(state)).toBe(text);
    expect(statusText(state)).toBe(`[ ${message} ]`);
  });

  test("going back to the saved text makes it unmodified", () => {
    const typed = press(opened("x\n"), "a");
    expect(typed.state.isModified).toBe(true);
    expect(press(typed.state, "<M-U>").state.isModified).toBe(false);
    const { state } = press(typed.state, "<^S>");
    const saved = answerEditor(state, { kind: "saved", name: "notes.txt" });
    expect(saved.isModified).toBe(false);
    const more = press(saved, "b").state;
    expect(press(more, "<M-U>").state.isModified).toBe(false);
    expect(press(more, "<M-U><M-U>").state.isModified).toBe(true);
  });

  test("the line of the change comes back to the middle of the screen", () => {
    const { state } = press(opened(TWENTY), "a<M-/><M-U>");
    expect(textRows(state)[0]).toBe("|line 1");
  });
});

describe("search @differential", () => {
  const TEXT = "tux\nGnome\nTux\n";

  test("finds the next text, whatever its case, and shows it until the next key", () => {
    const { state } = press(opened(TEXT), "<^F>TUX<Enter>");
    expect(shown(state)).toBe("tux\nGnome\n|Tux\n");
    expect(textRows(state)).toEqual(["tux", "Gnome", "|T[ux]"]);
    expect(textRows(press(state, "<^L>").state)[2]).toBe("|Tux");
    expect(statusText(state)).toBe("");
  });

  test("M-W and M-Q repeat it in both directions", () => {
    const { state } = press(opened(TEXT), "<^W>tux<Enter><M-W>");
    expect(shown(state)).toBe("|tux\nGnome\nTux\n");
    expect(statusText(state)).toBe("[ Search Wrapped ]");
    expect(shown(press(state, "<M-B>").state)).toBe("tux\nGnome\n|Tux\n");
    expect(shown(press(state, "<M-F>").state)).toBe("tux\nGnome\n|Tux\n");
  });

  test("the prompt offers the last text, and searches backwards after ^Q", () => {
    const { state } = press(opened(TEXT), "<^F>gnome<Enter><^Q>");
    expect(statusText(state)).toBe("Search [Backwards] [gnome]:");
    expect(statusText(press(state, "<Enter>").state)).toBe("[ This is the only occurrence ]");
    const long = press(opened(TEXT), `<^F>${"x".repeat(50)}<Enter><^F>`).state;
    expect(statusText(long)).toBe(`Search [${"x".repeat(26)}...]:`);
  });

  test("says what it does not find", () => {
    expect(statusText(press(opened(TEXT), "<^F>vim<Enter>").state)).toBe('[ "vim" not found ]');
    const long = press(opened(TEXT), `<^F>${"x".repeat(50)}<Enter>`).state;
    expect(statusText(long)).toBe(`[ "${"x".repeat(40)}..." not found ]`);
    expect(statusText(press(opened(TEXT), "<M-W>").state)).toBe("[ No current search pattern ]");
    expect(statusText(press(opened(TEXT), "<^F><Enter>").state)).toBe("[ Cancelled ]");
  });

  test("a match outside the screen moves to its middle", () => {
    const { state } = press(opened(TWENTY), "<^F>line 15<Enter>");
    expect(textRows(state)[4]).toBe("|l[ine 15]");
  });
});

describe("going to a line @differential", () => {
  test.each([
    ["2", "a\n|bcd\ne\n"],
    ["2,3", "a\nbc|d\ne\n"],
    ["2,-1", "a\nbcd|\ne\n"],
    ["2,-2", "a\nbc|d\ne\n"],
    ["-1", "a\nbcd\ne\n|"],
    ["-2", "a\nbcd\n|e\n"],
    ["99", "a\nbcd\ne\n|"],
    ["-99", "|a\nbcd\ne\n"],
    [",2", "a|\nbcd\ne\n"],
  ])("%s", (answer, expected) => {
    expect(edited("a\nbcd\ne\n", `<^/>${answer}<Enter>`)).toBe(expected);
  });

  test("does not take anything else", () => {
    const wrong = press(opened("a\n"), "<M-G>x<Enter>").state;
    expect(statusText(wrong)).toBe("[ Invalid line or column number ]");
    expect(statusText(press(opened("a\n"), "<^_><Enter>").state)).toBe("[ Cancelled ]");
  });

  test("^Y and ^V go to the ends", () => {
    expect(edited("a\nb\n", "<^/><^V>")).toBe("a\nb\n|");
    expect(edited("a\nb\n", "<^V><^/><^Y>")).toBe("|a\nb\n");
  });

  test("nano +LINE centres the line, and keeps the end of the text at the bottom", () => {
    const middle = opened(TWENTY, { position: { line: 10, column: 3 } });
    expect(textRows(middle)[4]).toBe("li|ne 10");
    const end = opened(TWENTY, { position: { line: -1, column: 0 } });
    expect(textRows(end)).toHaveLength(8);
    expect(textRows(end).at(-1)).toBe("| ");
  });
});

describe("messages @differential", () => {
  test("^C tells where the cursor is", () => {
    expect(statusText(press(opened("abc\nde\n"), "<ArrowDown><ArrowRight><^C>").state)).toBe(
      "[ line 2/3 (66%), col  2/ 3 ( 66%), char 5/7 (71%) ]",
    );
    expect(statusText(press(opened(""), "<^C>").state)).toBe(
      "[ line 1/1 (100%), col  1/ 1 (100%), char 0/0 ( 0%) ]",
    );
  });

  test("stay for 20 keys", () => {
    const { state } = press(opened(""), "a".repeat(19));
    expect(statusText(state)).toBe("[ Read ]");
    expect(statusText(press(state, "a").state)).toBe("");
  });

  test("M-N shows line numbers, ^Z says how to suspend, and others are unbound", () => {
    const { state } = press(opened("a\n"), "<M-N>");
    expect(statusText(state)).toBe("[ Line numbering enabled ]");
    expect(textRows(state)).toEqual(["[1] |a", "[2] "]);
    expect(statusText(press(state, "<M-N>").state)).toBe("[ Line numbering disabled ]");
    expect(statusText(press(state, "<^Z>").state)).toBe("[ To suspend, type ^T^Z ]");
    expect(statusText(press(state, "<M-Ä>").state)).toBe("[ Unbound key: M-Ä ]");
  });

  test("the game says which keys it does not simulate, and helps with ^G", () => {
    for (const key of ["^T", "^R", "^\\", "^J", "M-A", "M-]"]) {
      expect(press(opened("a\n"), `<${key}>`).state.notice).toEqual({ kind: "key", key });
    }
    expect(press(opened("a\n"), "<^F><M-R>").state).toMatchObject({
      notice: { kind: "key", key: "M-R" },
      mode: { kind: "edit" },
    });
    for (const keys of ["<^G>", "<^O><^G>", "x<^X><^G>"]) {
      expect(press(opened("a\n"), keys).state.notice).toEqual({ kind: "help" });
    }
    expect(press(opened("a\n"), "<^G>x").state.notice).toBeUndefined();
  });

  test("keys that mean nothing change nothing", () => {
    const state = press(opened(""), "a").state;
    expect(editorKey(state, "Unidentified", TEST_SIZE).state.lines).toBe(state.lines);
  });
});

describe("prompts @differential", () => {
  const answer = (keys: string): string => {
    const { state } = press(opened(""), `<^O>${keys}`);
    if (state.mode.kind !== "prompt") {
      throw new Error("no prompt");
    }
    const { answer: text, x } = state.mode;
    return `${text.slice(0, x)}|${text.slice(x)}`;
  };

  test("edit their answer like a line", () => {
    expect(answer("")).toBe("notes.txt|");
    expect(answer(".bak<Home>my-")).toBe("my-|notes.txt.bak");
    expect(answer("<Backspace><ArrowLeft><Delete>")).toBe("notes.t|");
    expect(answer("<ArrowLeft><ArrowRight><ArrowRight><Delete>")).toBe("notes.txt|");
    expect(answer("<^A><^H><^E>")).toBe("notes.txt|");
    expect(answer("<^K>x")).toBe("x|");
    expect(answer("<Tab><F9>")).toBe("notes.txt|");
  });

  test("take pasted text without its line breaks", () => {
    const { state } = press(opened(""), "<^F>");
    expect(statusText(typeInEditor(state, "a\nb", TEST_SIZE).state)).toBe("Search: ab");
  });

  test("^C cancels", () => {
    expect(statusText(press(opened(""), "<^O><^C>").state)).toBe("[ Cancelled ]");
  });
});

describe("saving and leaving @differential", () => {
  test("^O asks for the name, ^S does not", () => {
    const save = { kind: "save", name: "notes.txt", text: "ab\n", confirmed: false, closes: false };
    expect(press(opened("b\n"), "a<^O><Enter>").request).toEqual(save);
    expect(press(opened("b\n"), "a<^S>").request).toEqual(save);
    const unnamed = opened("", { name: "" });
    expect(statusText(press(unnamed, "<^S>").state)).toBe("Write to File:");
    expect(statusText(press(unnamed, "<^O><Enter>").state)).toBe("[ Cancelled ]");
  });

  test("^X closes an unmodified file, and asks for a modified one", () => {
    expect(press(opened("a\n"), "<^X>").request).toEqual({ kind: "close" });
    const asked = press(opened("a\n"), "x<^X>");
    expect(statusText(asked.state)).toBe("Save modified buffer?");
    expect(press(asked.state, "n").request).toEqual({ kind: "close" });
    expect(press(asked.state, "N").request).toEqual({ kind: "close" });
    expect(statusText(press(asked.state, "<^C>").state)).toBe("[ Cancelled ]");
    expect(press(asked.state, "q").state).toEqual(asked.state);
    expect(statusText(press(asked.state, "y").state)).toBe("Write to File: notes.txt");
    expect(press(asked.state, "Y<Enter>").request).toMatchObject({ closes: true });
  });

  test("the answer of the command shows", () => {
    const { state } = press(opened("a\nb\n"), "x<^O>.bak<Enter>");
    const saved = answerEditor(state, { kind: "saved", name: "notes.txt.bak" });
    expect(saved).toMatchObject({ name: "notes.txt.bak", isModified: false });
    expect(statusText(saved)).toBe("[ Wrote 2 lines ]");
    const failed = answerEditor(state, { kind: "failed", message: "Error writing x" });
    expect(failed).toMatchObject({ name: "notes.txt", isModified: true });
    expect(statusText(failed)).toBe("[ Error writing x ]");
    expect(answerEditor(saved, { kind: "failed", message: "x" })).toBe(saved);
  });

  test("another name and an existing file need a yes each", () => {
    const { state } = press(opened("a\n"), "x<^O>.bak<Enter>");
    const both = answerEditor(state, { kind: "unconfirmed", renames: true, exists: true });
    expect(statusText(both)).toBe("Save file under DIFFERENT NAME?");
    const second = press(both, "y").state;
    expect(statusText(second)).toBe('File "notes.txt.bak" exists; OVERWRITE?');
    expect(press(second, "y").request).toMatchObject({ name: "notes.txt.bak", confirmed: true });
    expect(statusText(press(second, "n").state)).toBe("Write to File: notes.txt.bak");
    const renamed = answerEditor(state, { kind: "unconfirmed", renames: true, exists: false });
    expect(press(renamed, "y").request).toMatchObject({ confirmed: true });
    const exists = answerEditor(state, { kind: "unconfirmed", renames: false, exists: true });
    expect(statusText(exists)).toContain("OVERWRITE?");
  });
});

describe("several files @differential", () => {
  test("the next file of the same nano keeps the cut text and the last search", () => {
    const first = press(opened("a\nb\n"), "<^F>b<Enter><^K><M-N>").state;
    const opening = { name: "x", text: "", message: "", lineNumbers: false };
    const next = openEditor({ ...opening, isNextFile: true }, first);
    expect(next).toMatchObject({ cutText: "b\n", searched: "b", lineNumbers: true, done: [] });
    const other = openEditor({ ...opening, isNextFile: false }, first);
    expect(other).toMatchObject({ cutText: "", searched: "", lineNumbers: false });
  });
});
