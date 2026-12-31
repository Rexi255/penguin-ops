import { describe, expect, test } from "vitest";

import {
  cellsOf,
  columnOf,
  countLines,
  deleteAt,
  findText,
  insertAt,
  lineCountText,
  linesOf,
  nextOffset,
  nextWord,
  offsetAt,
  placeAfter,
  placeBefore,
  previousOffset,
  previousWord,
  shownCharacter,
} from "./editor-text";

const LINES = linesOf("one two\n\nthree-four\n");

describe("lines", () => {
  test("end with an empty line, also without a line break at the end of the file", () => {
    expect(linesOf("")).toEqual([""]);
    expect(linesOf("a\nb")).toEqual(["a", "b", ""]);
    expect(linesOf("a\nb\n")).toEqual(["a", "b", ""]);
    expect(countLines(linesOf("a\nb"))).toBe(2);
    expect([0, 1, 2].map(lineCountText)).toEqual(["0 lines", "1 line", "2 lines"]);
  });
});

describe("characters", () => {
  test("a tab reaches to the next multiple of eight, a control character takes two cells", () => {
    expect(shownCharacter("\t", 3)).toBe("     ");
    expect(shownCharacter("\u0001", 0)).toBe("^A");
    expect(shownCharacter("\u007f", 0)).toBe("^?");
    expect(cellsOf("ä", 0)).toBe(1);
    expect(columnOf("a\tb", 2)).toBe(8);
  });

  test("offsetAt finds the character that covers a column", () => {
    expect([0, 1, 7, 8, 9, 50].map((column) => offsetAt("a\tb", column))).toEqual([
      0, 1, 1, 2, 3, 3,
    ]);
  });

  test("a step passes surrogate pairs and combining marks as one character", () => {
    const line = "e\u0301😀x";
    expect(nextOffset(line, 0)).toBe(2);
    expect(nextOffset(line, 2)).toBe(4);
    expect(previousOffset(line, 4)).toBe(2);
    expect(previousOffset(line, 2)).toBe(0);
  });
});

describe("places", () => {
  test("go on at the next and the previous line, and stop at the ends", () => {
    expect(placeAfter(LINES, { y: 0, x: 0 })).toEqual({ y: 0, x: 1 });
    expect(placeAfter(LINES, { y: 0, x: 7 })).toEqual({ y: 1, x: 0 });
    expect(placeAfter(LINES, { y: 3, x: 0 })).toEqual({ y: 3, x: 0 });
    expect(placeBefore(LINES, { y: 0, x: 3 })).toEqual({ y: 0, x: 2 });
    expect(placeBefore(LINES, { y: 1, x: 0 })).toEqual({ y: 0, x: 7 });
    expect(placeBefore(LINES, { y: 0, x: 0 })).toEqual({ y: 0, x: 0 });
  });

  test("words start after anything that is no letter or digit", () => {
    const starts = [];
    let place = { y: 0, x: 0 };
    for (let count = 0; count < 5; count += 1) {
      place = nextWord(LINES, place);
      starts.push(place);
    }
    expect(starts).toEqual([
      { y: 0, x: 4 },
      { y: 2, x: 0 },
      { y: 2, x: 6 },
      { y: 3, x: 0 },
      { y: 3, x: 0 },
    ]);
    expect(previousWord(LINES, { y: 3, x: 0 })).toEqual({ y: 2, x: 6 });
    expect(previousWord(LINES, { y: 2, x: 8 })).toEqual({ y: 2, x: 6 });
    expect(previousWord(LINES, { y: 2, x: 0 })).toEqual({ y: 0, x: 4 });
    expect(previousWord(LINES, { y: 0, x: 0 })).toEqual({ y: 0, x: 0 });
  });
});

describe("edits", () => {
  test("insertAt puts text with line breaks at a place and the cursor after it", () => {
    expect(insertAt(["ad", ""], { y: 0, x: 1 }, "b\nc")).toEqual({
      lines: ["ab", "cd", ""],
      y: 1,
      x: 1,
    });
  });

  test("text on the empty last line gets a new empty line after it", () => {
    expect(insertAt([""], { y: 0, x: 0 }, "a")).toEqual({ lines: ["a", ""], y: 0, x: 1 });
  });

  test("deleteAt removes a character or joins two lines", () => {
    expect(deleteAt(["ab", "c", ""], { y: 0, x: 0 })?.lines).toEqual(["b", "c", ""]);
    expect(deleteAt(["ab", "c", ""], { y: 0, x: 2 })?.lines).toEqual(["abc", ""]);
    expect(deleteAt(["a", "", ""], { y: 1, x: 0 })?.lines).toEqual(["a", ""]);
  });

  test("deleteAt keeps the last line break and the end of the text", () => {
    expect(deleteAt(["ab", ""], { y: 0, x: 2 })).toBeUndefined();
    expect(deleteAt(["ab", ""], { y: 1, x: 0 })).toBeUndefined();
  });
});

describe("findText", () => {
  const lines = linesOf("Tux a.b\ntux\n");

  test("ignores case and goes on at the other end", () => {
    expect(findText(lines, { y: 0, x: 0 }, "TUX", false)).toEqual({
      y: 1,
      x: 0,
      length: 3,
      wrapped: false,
    });
    expect(findText(lines, { y: 1, x: 0 }, "tux", false)).toMatchObject({ y: 0, wrapped: true });
    expect(findText(lines, { y: 1, x: 0 }, "tux", true)).toMatchObject({ y: 0, wrapped: false });
    expect(findText(lines, { y: 0, x: 0 }, "tux", true)).toMatchObject({ y: 1, wrapped: true });
  });

  test("takes special characters literally", () => {
    expect(findText(lines, { y: 0, x: 0 }, "a.b", false)).toMatchObject({ y: 0, x: 4 });
    for (const text of ["a-b", "/", "\\", "(", "[x]", "{2}", "^", "$", "a|b", "*"]) {
      expect(findText(lines, { y: 0, x: 0 }, text, false)).toBeUndefined();
      expect(findText([`-${text}`, ""], { y: 0, x: 0 }, text, false)).toMatchObject({ x: 1 });
    }
  });
});
