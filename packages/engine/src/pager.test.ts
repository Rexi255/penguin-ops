import { describe, expect, test } from "vitest";

import {
  fileLines,
  openPager,
  type PagerFile,
  pagerKey,
  type PagerSize,
  type PagerState,
  pagerView,
  shortPrompt,
} from "./pager";

/** A terminal of 5 rows: 4 rows of text and the prompt line. */
const SIZE: PagerSize = { rows: 5, columns: 20 };

/** A file of ten numbered lines. */
const TEN: PagerFile = {
  name: "ten.txt",
  text: Array.from({ length: 10 }, (_, index) => `line ${String(index + 1)}`).join("\n") + "\n",
};

function press(state: PagerState, ...keys: string[]): PagerState {
  return keys.reduce((current, key) => {
    const next = pagerKey(current, key, SIZE);
    if (next === "quit") {
      throw new Error(`the pager quit at ${key}`);
    }
    return next;
  }, state);
}

/** The text of the rows on the screen, a tilde for rows after the end. */
function shown(state: PagerState, size: PagerSize = SIZE): string[] {
  return pagerView(state, size).rows.map((row) =>
    row.kind === "tilde" ? "~" : row.segments.map((segment) => segment.text).join(""),
  );
}

describe("fileLines", () => {
  test.each([
    ["", []],
    ["a\n", ["a"]],
    ["a\nb", ["a", "b"]],
    ["a\n\n", ["a", ""]],
    ["a\tb", ["a       b"]],
    ["12345678\tx", ["12345678        x"]],
    ["bell\u0007", ["bell^G"]],
    ["del\u007f", ["del^?"]],
    ["a\tb\tc", ["a       b       c"]],
    ["\u0007\tx", ["^G      x"]],
  ])("%j has the lines %j", (text, lines) => {
    expect(fileLines(text)).toEqual(lines);
  });
});

describe("pagerView", () => {
  test("shows the first screen with the file's name as the prompt", () => {
    const view = pagerView(openPager([TEN]), SIZE);
    expect(shown(openPager([TEN]))).toEqual(["line 1", "line 2", "line 3", "line 4"]);
    expect(view.prompt).toBe("ten.txt");
    expect(view.typing).toBe(false);
  });

  test("fills the rows after the end of a short file with tildes", () => {
    const state = openPager([{ name: "short.txt", text: "only\n" }]);
    expect(shown(state)).toEqual(["only", "~", "~", "~"]);
    expect(pagerView(state, SIZE).prompt).toBe("short.txt (END)");
  });

  test("wraps long lines at the screen's width, wide characters as two cells", () => {
    const state = openPager([{ name: "wide", text: "abcdefgh\n日本語の\n" }]);
    expect(shown(state, { rows: 6, columns: 3 })).toEqual(["abc", "def", "gh", "日", "本"]);
    const narrow = openPager([{ name: "wide", text: "日本\n" }]);
    expect(shown(narrow, { rows: 3, columns: 1 })).toEqual(["日", "本"]);
  });

  test("shows standard input without a name", () => {
    expect(pagerView(openPager([{ name: undefined, text: "x\n" }]), SIZE).prompt).toBe("(END)");
    expect(pagerView(openPager([{ name: undefined, text: TEN.text }]), SIZE).prompt).toBe(":");
  });

  test("numbers several files on their first screen and names the next one at the end", () => {
    const files = [TEN, { name: "b.txt", text: "b\n" }];
    expect(pagerView(openPager(files), SIZE).prompt).toBe("ten.txt (file 1 of 2)");
    const atEnd = press(openPager(files), "G");
    expect(pagerView(atEnd, SIZE).prompt).toBe("(END) - Next: b.txt");
  });

  test("shows : after the first move, before the end", () => {
    expect(pagerView(press(openPager([TEN]), "j"), SIZE).prompt).toBe(":");
  });

  test("throws without files", () => {
    expect(() => openPager([])).toThrow("the pager needs at least one file");
  });
});

describe("pagerKey: moving", () => {
  test.each([
    [[" "], "line 5"],
    [["f"], "line 5"],
    [["z"], "line 5"],
    [["PageDown"], "line 5"],
    [[" ", "b"], "line 1"],
    [[" ", "w"], "line 1"],
    [[" ", "PageUp"], "line 1"],
    [["j"], "line 2"],
    [["e"], "line 2"],
    [["Enter"], "line 2"],
    [["ArrowDown"], "line 2"],
    [["j", "j", "k"], "line 2"],
    [["j", "y"], "line 1"],
    [["j", "ArrowUp"], "line 1"],
    [["d"], "line 3"],
    [["d", "u"], "line 1"],
    [["d", "d", "u"], "line 3"],
    [["G"], "line 7"],
    [[">"], "line 7"],
    [["End"], "line 7"],
    [["G", "g"], "line 1"],
    [["G", "<"], "line 1"],
    [["G", "Home"], "line 1"],
  ])("%j shows %s at the top", (keys, top) => {
    expect(shown(press(openPager([TEN]), ...keys))[0]).toBe(top);
  });

  test("stops at the last screen and at the top", () => {
    const end = press(openPager([TEN]), " ", " ", " ", " ");
    expect(shown(end)).toEqual(["line 7", "line 8", "line 9", "line 10"]);
    expect(pagerView(end, SIZE).prompt).toBe("(END)");
    expect(shown(press(openPager([TEN]), "k", "b"))[0]).toBe("line 1");
  });

  test("ignores keys it does not know", () => {
    const state = openPager([TEN]);
    expect(pagerKey(state, "x", SIZE)).toBe(state);
    expect(pagerKey(state, "ArrowLeft", SIZE)).toBe(state);
  });

  test("quits with q, Q and :q", () => {
    expect(pagerKey(openPager([TEN]), "q", SIZE)).toBe("quit");
    expect(pagerKey(openPager([TEN]), "Q", SIZE)).toBe("quit");
    expect(pagerKey(press(openPager([TEN]), ":"), "q", SIZE)).toBe("quit");
    expect(pagerKey(press(openPager([TEN]), ":"), "Q", SIZE)).toBe("quit");
  });
});

describe("pagerKey: files", () => {
  const files = [TEN, { name: "b.txt", text: "b\n" }];

  test(":n and :p change the file, at its top and first screen", () => {
    const second = press(openPager(files), "j", ":", "n");
    expect(shown(second)).toEqual(["b", "~", "~", "~"]);
    expect(pagerView(second, SIZE).prompt).toBe("b.txt (file 2 of 2) (END)");
    expect(shown(press(second, ":", "p"))[0]).toBe("line 1");
  });

  test("says when there is no next or previous file, until the next key", () => {
    const noNext = press(openPager(files), ":", "n", ":", "n");
    expect(pagerView(noNext, SIZE).prompt).toBe("No next file  (press RETURN)");
    expect(pagerView(press(noNext, "Enter"), SIZE).prompt).toBe("b.txt (file 2 of 2) (END)");
    const noPrevious = press(openPager(files), ":", "p");
    expect(pagerView(noPrevious, SIZE).prompt).toBe("No previous file  (press RETURN)");
  });

  test("shows : while a colon command is typed and ignores other commands", () => {
    const colon = press(openPager(files), ":");
    expect(pagerView(colon, SIZE)).toMatchObject({ prompt: ":", typing: true });
    expect(pagerView(press(colon, "x"), SIZE).prompt).toBe("ten.txt (file 1 of 2)");
  });
});

describe("pagerKey: searching", () => {
  test("/ types a pattern, Enter moves its line to the top and highlights the matches", () => {
    const typing = press(openPager([TEN]), "/", "l", "i", "n", "e", " ", "7");
    expect(pagerView(typing, SIZE)).toMatchObject({ prompt: "/line 7", typing: true });
    const found = press(typing, "Enter");
    expect(shown(found)[0]).toBe("line 7");
    expect(pagerView(found, SIZE).rows[0]).toEqual({
      kind: "text",
      segments: [{ text: "line 7", match: true }],
    });
  });

  test("searches with extended regular expressions, case-sensitive", () => {
    const found = press(openPager([TEN]), "/", ...Array.from("e (8|9)"), "Enter");
    expect(shown(found)[0]).toBe("line 8");
    const both = pagerView(press(openPager([TEN]), "/", "1", "Enter"), SIZE);
    expect(both.rows[0]).toEqual({
      kind: "text",
      segments: [
        { text: "line ", match: false },
        { text: "1", match: true },
      ],
    });
    const none = press(openPager([TEN]), "/", ...Array.from("LINE"), "Enter");
    expect(pagerView(none, SIZE).prompt).toBe("Pattern not found  (press RETURN)");
  });

  test("Enter and Space only close a message, any other key also does its work", () => {
    const none = press(openPager([TEN]), "/", ...Array.from("LINE"), "Enter");
    for (const key of ["Enter", " "]) {
      const closed = press(none, key);
      expect(pagerView(closed, SIZE).prompt).not.toContain("press RETURN");
      expect(shown(closed)[0]).toBe("line 1");
    }
    expect(shown(press(none, "j"))[0]).toBe("line 2");
    expect(pagerView(press(none, "/"), SIZE)).toMatchObject({ prompt: "/", typing: true });
    expect(pagerKey(none, "q", SIZE)).toBe("quit");
  });

  test("@differential puts a match near the end at the top, with tildes after the end", () => {
    const found = press(openPager([TEN]), "/", ...Array.from("line 8"), "Enter");
    expect(shown(found)).toEqual(["line 8", "line 9", "line 10", "~"]);
    expect(pagerView(found, SIZE).prompt).toBe("(END)");
    expect(shown(press(found, " "))[0]).toBe("line 8");
    expect(shown(press(found, "k"))[0]).toBe("line 7");
  });

  test("n and N repeat the search after and before the line of the last match", () => {
    const first = press(openPager([TEN]), "/", ...Array.from("line [2-6]"), "Enter");
    expect(shown(first)[0]).toBe("line 2");
    expect(shown(press(first, "n"))[0]).toBe("line 3");
    expect(shown(press(first, "n", "n", "N"))[0]).toBe("line 3");
  });

  test("? searches backward from the bottom line of the screen", () => {
    const found = press(openPager([TEN]), "?", ...Array.from("line [0-9]$"), "Enter");
    expect(shown(found)[0]).toBe("line 4");
    expect(shown(press(found, "n"))[0]).toBe("line 3");
  });

  test("an empty pattern repeats the last search", () => {
    const first = press(openPager([TEN]), "/", ...Array.from("line 2"), "Enter");
    expect(shown(press(first, "/", "Enter"))[0]).toBe("line 2");
    const none = press(openPager([TEN]), "/", "Enter");
    expect(pagerView(none, SIZE).prompt).toBe("No previous regular expression  (press RETURN)");
    expect(pagerView(press(openPager([TEN]), "n"), SIZE).prompt).toBe(
      "No previous regular expression  (press RETURN)",
    );
  });

  test("an empty pattern runs the last search again, also in the other direction", () => {
    const first = press(openPager([TEN]), "/", ...Array.from("line [2-6]"), "Enter", "j");
    expect(shown(first)[0]).toBe("line 3");
    const backward = press(first, "?", "Enter");
    expect(shown(backward)[0]).toBe("line 6");
    expect(pagerView(backward, SIZE).prompt).toBe(":");
  });

  test("a pattern that matches the empty string highlights only its non-empty matches", () => {
    const file: PagerFile = { name: "gaps", text: "line 1\n\nline 3\n" };
    const empty = press(openPager([file]), "/", "x", "*", "Enter");
    expect(pagerView(empty, SIZE).rows.slice(0, 2)).toEqual([
      { kind: "text", segments: [{ text: "line 1", match: false }] },
      { kind: "text", segments: [{ text: "", match: false }] },
    ]);
    const some = press(openPager([file]), "/", "i", "*", "Enter");
    expect(pagerView(some, SIZE).rows[0]).toEqual({
      kind: "text",
      segments: [
        { text: "l", match: false },
        { text: "i", match: true },
        { text: "ne 1", match: false },
      ],
    });
  });

  // The search spends the whole step budget of the real matcher, which the pager does not let a
  // caller set: about 1.5 seconds, and about 5 under the coverage run's instrumentation, which is
  // Vitest's default timeout. The budget itself is tested with small budgets in regex.test.ts.
  test(
    "a search that runs out of steps on the way shows the game notice",
    { timeout: 120_000 },
    () => {
      // The program fits, but each of the 2,000 characters steps through tens of thousands of
      // threads: more than the budget of one search.
      const file: PagerFile = { name: "long", text: `${"x".repeat(2_000)}\n` };
      const pattern = "(x{1,1000}){1,40}y";
      const complex = press(openPager([file]), "/", ...Array.from(pattern), "Enter");
      expect(pagerView(complex, SIZE)).toMatchObject({ notice: "complex-pattern" });
    },
  );

  test("Backspace deletes a character and leaves the search on an empty line", () => {
    const typing = press(openPager([TEN]), "/", "a", "b", "Backspace");
    expect(pagerView(typing, SIZE).prompt).toBe("/a");
    expect(pagerView(press(typing, "Backspace", "Backspace"), SIZE).prompt).toBe("ten.txt");
    expect(pagerView(press(typing, "ArrowLeft"), SIZE).prompt).toBe("/a");
  });

  test("reports an invalid pattern", () => {
    const invalid = press(openPager([TEN]), "/", "(", "Enter");
    expect(pagerView(invalid, SIZE).prompt).toBe("Unmatched ( or \\(  (press RETURN)");
  });

  test("a pattern too complex for the game's matcher shows a game notice until a key", () => {
    const complex = press(openPager([TEN]), "/", ...Array.from("(e{1,1000}){1,1000}"), "Enter");
    expect(pagerView(complex, SIZE)).toMatchObject({
      prompt: "",
      typing: false,
      notice: "complex-pattern",
    });
    expect(shown(complex)[0]).toBe("line 1");
    const after = press(complex, "j");
    expect(pagerView(after, SIZE)).toMatchObject({ prompt: "ten.txt", notice: undefined });
    expect(shown(after)[0]).toBe("line 1");
  });

  test("a nested repetition is searched without exponential backtracking", () => {
    const line = "a".repeat(60);
    const file: PagerFile = { name: "log", text: `${line}\nend: ok\n` };
    const found = press(openPager([file]), "/", ...Array.from("(a+)+:|d:"), "Enter");
    expect(pagerView(found, SIZE).rows[0]).toEqual({
      kind: "text",
      segments: [
        { text: "en", match: false },
        { text: "d:", match: true },
        { text: " ok", match: false },
      ],
    });
  });

  test("empty matches are not highlighted, and the next match starts after them", () => {
    const found = press(openPager([TEN]), "/", ...Array.from("x*1"), "Enter");
    expect(pagerView(found, SIZE).rows[0]).toEqual({
      kind: "text",
      segments: [
        { text: "line ", match: false },
        { text: "1", match: true },
      ],
    });
  });
});

describe("shortPrompt", () => {
  test("is : when nothing else applies", () => {
    expect(shortPrompt({ ...openPager([TEN]), firstScreen: false }, false)).toBe(":");
  });
});
