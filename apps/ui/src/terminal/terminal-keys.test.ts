import { describe, expect, test } from "vitest";

import {
  columnsFor,
  DEFAULT_ROWS,
  editorKeyOf,
  programKeyOf,
  rowsFor,
  DEFAULT_COLUMNS,
  type TerminalKey,
  type TerminalKeyAction,
  terminalKeyAction,
} from "./terminal-keys";

function key(name: string, modifiers: Partial<Omit<TerminalKey, "key">> = {}): TerminalKey {
  return {
    key: name,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    shiftKey: false,
    ...modifiers,
  };
}

describe("terminalKeyAction", () => {
  test.each<[string, TerminalKeyAction]>([
    ["Enter", "submit"],
    ["Backspace", "delete-backward"],
    ["Delete", "delete-forward"],
    ["ArrowLeft", "move-left"],
    ["ArrowRight", "move-right"],
    ["ArrowUp", "history-up"],
    ["ArrowDown", "history-down"],
    ["Home", "move-to-start"],
    ["End", "move-to-end"],
    ["Tab", "complete"],
  ])("maps %s to %s", (name, action) => {
    expect(terminalKeyAction(key(name))).toBe(action);
  });

  test.each<[string, TerminalKeyAction]>([
    ["a", "move-to-start"],
    ["e", "move-to-end"],
    ["c", "interrupt"],
    ["l", "clear-screen"],
    ["d", "end-input"],
    ["A", "move-to-start"],
  ])("maps Ctrl+%s to %s", (name, action) => {
    expect(terminalKeyAction(key(name, { ctrlKey: true }))).toBe(action);
  });

  test.each(["w", "r", "u", "k", "z", "x"])(
    "ignores Ctrl+%s, which readline binds but the game does not simulate yet",
    (name) => {
      expect(terminalKeyAction(key(name, { ctrlKey: true }))).toBe("ignore");
    },
  );

  test.each<[string, TerminalKeyAction]>([
    ["Enter", "submit"],
    ["Backspace", "delete-backward"],
    ["PageUp", "scroll-up"],
    ["PageDown", "scroll-down"],
  ])("maps Shift+%s to %s", (name, action) => {
    expect(terminalKeyAction(key(name, { shiftKey: true }))).toBe(action);
  });

  test("leaves typed characters, Esc, the F-keys and the plain page keys to the browser", () => {
    for (const name of ["a", "Z", " ", "~", "Escape", "F1", "F11", "PageUp", "Dead", "Shift"]) {
      expect(terminalKeyAction(key(name))).toBeUndefined();
    }
  });

  test("leaves Shift+Tab to the browser, so the focus can leave the terminal", () => {
    expect(terminalKeyAction(key("Tab", { shiftKey: true }))).toBeUndefined();
  });

  test("leaves the paste keys to the browser", () => {
    expect(terminalKeyAction(key("v", { ctrlKey: true }))).toBeUndefined();
    expect(terminalKeyAction(key("V", { ctrlKey: true, shiftKey: true }))).toBeUndefined();
  });

  test("never takes an AltGr character (Ctrl+Alt on Windows) for a Ctrl key", () => {
    for (const name of ["@", "~", "|", "{", "e", "l"]) {
      expect(terminalKeyAction(key(name, { ctrlKey: true, altKey: true }))).toBeUndefined();
    }
  });

  test("leaves Alt and Meta combinations and Ctrl with other keys to the browser", () => {
    expect(terminalKeyAction(key("b", { altKey: true }))).toBeUndefined();
    expect(terminalKeyAction(key("c", { metaKey: true }))).toBeUndefined();
    expect(terminalKeyAction(key("Enter", { ctrlKey: true }))).toBeUndefined();
    expect(terminalKeyAction(key("1", { ctrlKey: true }))).toBeUndefined();
    expect(terminalKeyAction(key("ArrowLeft", { ctrlKey: true }))).toBeUndefined();
  });
});

describe("columnsFor", () => {
  test("counts the whole cells that fit", () => {
    expect(columnsFor(768, 9.6)).toBe(80);
    expect(columnsFor(775, 9.6)).toBe(80);
    expect(columnsFor(5, 9.6)).toBe(1);
  });

  test("counts a width a hair below a whole number of cells as that number", () => {
    expect(columnsFor(767.999, 9.6)).toBe(80);
  });

  test("falls back to 80 columns without a measured size", () => {
    expect(columnsFor(0, 9.6)).toBe(DEFAULT_COLUMNS);
    expect(columnsFor(800, 0)).toBe(DEFAULT_COLUMNS);
    expect(columnsFor(Number.NaN, 9.6)).toBe(DEFAULT_COLUMNS);
    expect(DEFAULT_COLUMNS).toBe(80);
  });
});

describe("programKeyOf", () => {
  test.each(["q", "G", " ", "/", "Enter", "Backspace", "ArrowDown", "PageDown", "Home"])(
    "passes %j to the program",
    (name) => {
      expect(programKeyOf(key(name))).toBe(name);
    },
  );

  test("passes a character typed with AltGr and with Shift", () => {
    expect(programKeyOf(key("|", { ctrlKey: true, altKey: true }))).toBe("|");
    expect(programKeyOf(key("N", { shiftKey: true }))).toBe("N");
  });

  test.each([
    key("Escape"),
    key("Tab"),
    key("F1"),
    key("F11"),
    key("c", { ctrlKey: true }),
    key("v", { ctrlKey: true }),
    key("x", { altKey: true }),
    key("q", { metaKey: true }),
    key("ArrowLeft", { ctrlKey: true, altKey: true }),
  ])("leaves %j to the game and the browser", (event) => {
    expect(programKeyOf(event)).toBeUndefined();
  });
});

describe("rowsFor", () => {
  test("counts the whole rows that fit, at least 2", () => {
    expect(rowsFor(576, 24)).toBe(24);
    expect(rowsFor(590, 24)).toBe(24);
    expect(rowsFor(10, 24)).toBe(2);
  });

  test("falls back to 24 rows when a size is unknown", () => {
    expect(rowsFor(0, 24)).toBe(DEFAULT_ROWS);
    expect(rowsFor(576, Number.NaN)).toBe(DEFAULT_ROWS);
  });
});

describe("editorKeyOf (ADR 0195)", () => {
  test.each<[string, Partial<Omit<TerminalKey, "key">>, string]>([
    ["x", { ctrlKey: true }, "^X"],
    ["/", { ctrlKey: true, shiftKey: true }, "^/"],
    ["ArrowLeft", { ctrlKey: true }, "^ArrowLeft"],
    ["u", { altKey: true }, "M-U"],
    ["Enter", {}, "Enter"],
    ["Tab", {}, "Tab"],
    ["PageDown", {}, "PageDown"],
  ])("names %s %o like nano: %s", (name, modifiers, expected) => {
    expect(editorKeyOf(key(name, modifiers))).toBe(expected);
  });

  test.each<[string, Partial<Omit<TerminalKey, "key">>]>([
    ["a", {}],
    ["A", { shiftKey: true }],
    ["@", { ctrlKey: true, altKey: true }],
    ["Escape", {}],
    ["F1", {}],
    ["Tab", { shiftKey: true }],
    ["Tab", { altKey: true }],
    ["v", { ctrlKey: true }],
    ["C", { ctrlKey: true, shiftKey: true }],
    ["+", { ctrlKey: true }],
    ["-", { ctrlKey: true }],
    ["0", { ctrlKey: true }],
    ["k", { metaKey: true }],
    ["Control", { ctrlKey: true }],
  ])("leaves %s %o to the text field, the game and the browser", (name, modifiers) => {
    expect(editorKeyOf(key(name, modifiers))).toBeUndefined();
  });
});
