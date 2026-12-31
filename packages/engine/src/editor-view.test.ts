// Tests of the screen of `nano` (ADR 0195); not compared with a real nano 8.4 yet (`@differential`).
import { describe, expect, test } from "vitest";

import { opened, press, rowText, TEST_SIZE } from "./editor-testing";
import { editorView } from "./editor-view";
import { displayWidth } from "./display-width";
import type { EditorState } from "./editor";

const WIDE = "a".repeat(100);

function title(state: EditorState, columns = 80): string | undefined {
  return editorView(state, { rows: 24, columns }).title;
}

function firstRow(state: EditorState, columns: number): string {
  return rowText(editorView(state, { rows: 24, columns }).rows[0] ?? []);
}

describe("the title bar @differential", () => {
  test("names nano, the file in the middle, and says whether it is modified", () => {
    expect(title(opened(""))).toBe(`  GNU nano 8.4${" ".repeat(23)}notes.txt${" ".repeat(34)}`);
    const modified = title(press(opened(""), "x").state);
    expect(modified).toBe(`  GNU nano 8.4${" ".repeat(23)}notes.txt${" ".repeat(24)}Modified  `);
    expect(title(opened("", { name: "" }))).toContain("New Buffer");
    expect(title(opened("", { buffers: { number: 1, total: 3 } }))).toMatch(/^ {2}\[1\/3\] /u);
  });

  test("is as wide as the terminal, whatever has to go", () => {
    for (const name of ["a", "notes.txt", "d/".repeat(30)]) {
      for (const keys of ["", "x"]) {
        const { state } = press(opened("", { name }), keys);
        for (let columns = 1; columns <= 90; columns += 1) {
          expect(displayWidth(title(state, columns) ?? "")).toBe(columns);
        }
      }
    }
  });

  test("shows the end of a name that is too long", () => {
    const state = opened("", { name: `${"d/".repeat(30)}end` });
    expect(title(state, 20)).toBe("...d/d/d/d/d/d/d/end");
    expect(title(state, 70)).toContain("d/end");
    expect(title(state, 70)).not.toContain("GNU nano");
  });
});

describe("the text @differential", () => {
  test("a long line ends with > and scrolls only when the cursor is in it", () => {
    const state = opened(`${WIDE}\nb\n`);
    expect(firstRow(state, 20)).toBe(`|a${"a".repeat(18)}[>]`);
    const end = press(state, "<End>", { rows: 24, columns: 20 }).state;
    expect(firstRow(end, 20)).toBe(`[<]${"a".repeat(15)}| `);
    expect(firstRow(press(end, "<ArrowDown>").state, 20)).toBe(`${"a".repeat(19)}[>]`);
  });

  test("a line as wide as the terminal needs no mark", () => {
    const state = press(opened(`${"a".repeat(20)}\n`), "<ArrowDown>").state;
    expect(firstRow(state, 20)).toBe("a".repeat(20));
  });

  test("tabs, control characters and wide characters keep their cells", () => {
    expect(firstRow(opened("\tb\u0001\n"), 20)).toBe(`| ${" ".repeat(7)}b^A`);
    const wide = press(opened(`${"漢".repeat(20)}\n`), "<End>", { rows: 24, columns: 21 }).state;
    expect(displayWidth(firstRow(wide, 21).replace(/[|[\]]/gu, ""))).toBeLessThanOrEqual(21);
    const down = press(wide, "<ArrowDown>").state;
    expect(firstRow(down, 20)).toBe(`${"漢".repeat(9)} [>]`);
  });

  test("line numbers stand in a margin, unless the terminal is too narrow", () => {
    const state = opened("x\n".repeat(9), { lineNumbers: true });
    expect(firstRow(state, 20)).toBe("[ 1] |x");
    expect(firstRow(state, 8)).toBe("|x");
  });

  test("the cursor stays on the screen when the terminal gets lower", () => {
    const { state } = press(opened("x\n".repeat(30)), "<ArrowDown>".repeat(15), {
      rows: 24,
      columns: 80,
    });
    const rows = editorView(state, { rows: 10, columns: 80 }).rows.map(rowText);
    expect(rows).toHaveLength(6);
    expect(rows.at(-1)).toBe("|x");
  });
});

describe("the bars @differential", () => {
  const bars = (keys: string, columns = 80): string[] => {
    const { state } = press(opened("a\n"), keys);
    const { status, shortcuts } = editorView(state, { rows: 24, columns });
    return [status, ...shortcuts].map(rowText);
  };

  test("the shortcuts fill the columns in pairs", () => {
    expect(bars("")).toEqual([
      `${" ".repeat(36)}[[ Read ]]`,
      "[^G] Help      [^O] Write Out [^F] Where Is  [^K] Cut       [^T] Execute   [^C] Location    ",
      "[^X] Exit      [^R] Read File [^\\] Replace   [^U] Paste     [^J] Justify   [^/] Go To Line  ",
    ]);
  });

  test("an odd number of shortcuts gives the last ones more room", () => {
    const [, first, second] = bars("<^/>");
    expect(first).toMatch(/\[\^T\] Go To Text/u);
    expect(second).toMatch(/\[\^V\] Last Line/u);
    expect(displayWidth((first ?? "").replace(/[[\]]/gu, ""))).toBe(80);
  });

  test("a question offers its answers", () => {
    expect(bars("x<^X>")).toEqual([
      `[Save modified buffer? ]| [${" ".repeat(57)}]`,
      `[ Y] Yes${" ".repeat(10)}`,
      `[ N] No${" ".repeat(11)}[^C] Cancel${" ".repeat(7)}`,
    ]);
  });

  test("a prompt fills the status bar and scrolls a long answer", () => {
    expect(bars("<^F>tux")[0]).toBe(`[Search: tux]| [${" ".repeat(68)}]`);
    expect(bars("<^F>tux<Home>")[0]).toBe(`[Search: ]|t[ux${" ".repeat(69)}]`);
    const long = bars(`<^F>${"x".repeat(100)}`)[0] ?? "";
    expect(long).toMatch(/^\[Search:<x+\]\| \[ +\]$/u);
    expect(displayWidth(long.replace(/[[\]|]/gu, ""))).toBe(80);
  });

  test("a long name in the question about an existing file loses its start", () => {
    const { state } = press(opened("a\n"), "<^S>");
    const question = {
      kind: "overwrite",
      exists: true,
      save: { kind: "save", name: `${WIDE}.txt`, text: "", confirmed: false, closes: false },
    } as const;
    const view = editorView({ ...state, mode: { kind: "question", question } }, TEST_SIZE);
    const text = view.status.map((segment) => segment.text).join("");
    expect(text).toMatch(/^File "\.\.\.a+\.txt" exists; OVERWRITE\? /u);
    expect(displayWidth(text)).toBe(80);
  });

  test("a low terminal has no shortcuts, a very low one no title", () => {
    const state = opened("a\n");
    expect(editorView(state, { rows: 4, columns: 80 })).toMatchObject({ shortcuts: [] });
    expect(editorView(state, { rows: 4, columns: 80 }).title).toBeDefined();
    expect(editorView(state, { rows: 2, columns: 80 }).title).toBeUndefined();
  });

  test("tiny terminals do not break it", () => {
    for (let columns = 1; columns < 30; columns += 1) {
      for (const keys of ["", "<^F>abc", "x<^X>", "<M-N>", "<^C>"]) {
        const { state } = press(opened("a\tb\n"), keys, { rows: 1, columns });
        expect(() => editorView(state, { rows: 6, columns })).not.toThrow();
      }
    }
  });
});
