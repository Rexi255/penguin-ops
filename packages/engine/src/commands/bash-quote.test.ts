import { describe, expect, test } from "vitest";

import { backslashQuoted, doubleQuoted, quotedIfNeeded } from "./bash-quote";

describe("the quotes of bash", () => {
  test.each([
    ["a b", "a\\ b", "'a b'"],
    ["it's", "it\\'s", "'it'\\''s'"],
    ["a,b", "a\\,b", "a,b"],
    ["~x", "\\~x", "'~x'"],
    ["x~", "x~", "x~"],
    ["x=~", "x=\\~", "'x=~'"],
    ["a:~", "a:\\~", "'a:~'"],
    ["#a", "\\#a", "'#a'"],
    ["a#", "a#", "a#"],
    ["{a}", "\\{a\\}", "'{a}'"],
    ["[x]!^*", "\\[x\\]\\!\\^\\*", "'[x]!^*'"],
    ["%@+-:=ä", "%@+-:=ä", "%@+-:=ä"],
    ["\\", "\\\\", "'\\'"],
    ["", "''", ""],
    ["a\nb", "$'a\\nb'", "$'a\\nb'"],
    ["\x1b'\\\x01ä", "$'\\E\\'\\\\\\001ä'", "$'\\E\\'\\\\\\001ä'"],
  ])("%j", (text, backslash, single) => {
    expect(backslashQuoted(text)).toBe(backslash);
    expect(quotedIfNeeded(text)).toBe(single);
  });

  test("double quotes", () => {
    expect(doubleQuoted('a"b$c`d\\e!f')).toBe('"a\\"b\\$c\\`d\\\\e!f"');
    expect(doubleQuoted("a\tb")).toBe("$'a\\tb'");
  });
});
