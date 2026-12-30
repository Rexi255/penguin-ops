import { expect, test } from "vitest";

import { decodeAnsiC } from "./ansi-c";

test.each([
  ["plain", "plain"],
  ["\\a\\b\\e\\E\\f\\n\\r\\t\\v", "\x07\b\x1b\x1b\f\n\r\t\v"],
  ["\\\\ \\' \\\" \\?", "\\ ' \" ?"],
  ["\\101\\0611", "A11"],
  ["\\x41\\x4a4", "AJ4"],
  ["\\xc3\\xa4", "ä"],
  ["\\u00e4\\U0001f427", "ä🐧"],
  ["\\cA\\c?", "\x01\x7f"],
  ["\\q\\8\\xg", "\\q\\8\\xg"],
  ["🐧\\n", "🐧\n"],
  ["a\\0b", "a"],
])("%s", (source, text) => {
  expect(decodeAnsiC(source)).toBe(text);
});

test("bytes that are no UTF-8 text and surrogates have no text", () => {
  expect(decodeAnsiC("\\xff")).toBeUndefined();
  expect(decodeAnsiC("\\ud800")).toBeUndefined();
});
