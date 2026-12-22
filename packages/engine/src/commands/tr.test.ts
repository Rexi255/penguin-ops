import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { tr } from "./tr";
import { testShell } from "./test-shell";

const run = testShell([echo, tr], {
  "/home/alice/docs/": {},
});

describe("tr", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    ["tr", "", "tr: missing operand\nTry 'tr --help' for more information.\n", 1],
    [
      "tr a",
      "",
      "tr: missing operand after ‘a’\nTwo strings must be given when translating.\nTry 'tr --help' for more information.\n",
      1,
    ],
    [
      "tr -d a b",
      "",
      "tr: extra operand ‘b’\nOnly one string may be given when deleting without squeezing repeats.\nTry 'tr --help' for more information.\n",
      1,
    ],
    [
      "tr -ds a",
      "",
      "tr: missing operand after ‘a’\nTwo strings must be given when both deleting and squeezing repeats.\nTry 'tr --help' for more information.\n",
      1,
    ],
    ["tr -s", "", "tr: missing operand\nTry 'tr --help' for more information.\n", 1],
    ["tr a b c", "", "tr: extra operand ‘c’\nTry 'tr --help' for more information.\n", 1],
    ["tr -d", "", "tr: missing operand\nTry 'tr --help' for more information.\n", 1],
    ["tr -ds a b c", "", "tr: extra operand ‘c’\nTry 'tr --help' for more information.\n", 1],
    ["tr z-a b", "", "tr: range-endpoints of 'z-a' are in reverse collating sequence order\n", 1],
    ["tr '[:foo:]' b", "", "tr: invalid character class ‘foo’\n", 1],
    ["tr '[=ab=]' b", "", "tr: ab: equivalence class operand must be a single character\n", 1],
    ["tr a '[=b=]'", "", "tr: [=c=] expressions may not appear in string2 when translating\n", 1],
    [
      "tr a '[:digit:]'",
      "",
      "tr: when translating, the only character classes that may appear in\nstring2 are 'upper' and 'lower'\n",
      1,
    ],
    ["tr '[:lower:]' 'a[:upper:]'", "", "tr: misaligned [:upper:] and/or [:lower:] construct\n", 1],
    ["tr a ''", "", "tr: when not truncating set1, string2 must be non-empty\n", 1],
    ["tr 'a*' '[b*][c*]'", "", "tr: only one [c*] repeat construct may appear in string2\n", 1],
    ["tr '[a*]' b", "", "tr: the [c*] repeat construct may not appear in string1\n", 1],
    [
      "tr -d a '[b*]'",
      "",
      "tr: extra operand ‘[b*]’\nOnly one string may be given when deleting without squeezing repeats.\nTry 'tr --help' for more information.\n",
      1,
    ],
    [
      "tr -ds a '[b*]'",
      "",
      "tr: the [c*] construct may appear in string2 only when translating\n",
      1,
    ],
    [
      "tr abcdefghijklmnopqrstuvwxyz1 '[:upper:]'",
      "",
      "tr: misaligned [:upper:] and/or [:lower:] construct\n",
      1,
    ],
    [
      "tr -c '[:alpha:]' ab",
      "",
      "tr: when translating with complemented character classes,\nstring2 must map all characters in the domain to one\n",
      1,
    ],
    [
      "echo a400 | tr '\\400' x",
      "a4xx\n",
      "tr: warning: the ambiguous octal escape \\400 is being\n\tinterpreted as the 2-byte sequence \\040, 0\n",
      0,
    ],
    [
      "echo 'a\\b' | tr 'a\\' xy",
      "xyb\n",
      "tr: warning: an unescaped backslash at end of string is not portable\n",
      0,
    ],
    ["echo 'a b' | tr '\\n-a' x", "xxbx", "", 0],
    ["tr 'b*' '[a*x]'", "", "tr: invalid repeat count ‘x’ in [c*n] construct\n", 1],
    ["echo aaab | tr '[a*3]' b", "bbbb\n", "", 0],
    ["echo a-b-c | tr -- a- xy", "xybyc\n", "", 0],
    ["echo a-c | tr 'c-' xy", "ayx\n", "", 0],
    ["echo aabbcc | tr -s ab xy", "xycc\n", "", 0],
    ["echo aabbcc | tr -ds a b", "bcc\n", "", 0],
    ["echo aabbcc | tr -s a-b", "abcc\n", "", 0],
    ["echo Hello | tr '[:upper:][:lower:]' '[:lower:][:upper:]'", "hELLO\n", "", 0],
    ["echo Hello | tr '[:upper:]' '[:lower:]x'", "hello\n", "", 0],
    [
      "echo Hello | tr 'A-Z' '[:lower:]'",
      "",
      "tr: misaligned [:upper:] and/or [:lower:] construct\n",
      1,
    ],
    ["echo Hello | tr '[:upper:]' 'a-z'", "hello\n", "", 0],
    ["echo Hello | tr a-z A-Z", "HELLO\n", "", 0],
    ["echo Hello | tr -t abcdefgh xy", "Hello\n", "", 0],
    ["echo Hello | tr -t a-z xyzuv", "Hvllo\n", "", 0],
    [
      "tr '[:lower:]a' '[:lower:]'",
      "",
      "tr: when translating with string1 longer than string2,\nthe latter string must not end with a character class\n",
      1,
    ],
    [
      "tr -c a '[:upper:]'",
      "",
      "tr: when translating with string1 longer than string2,\nthe latter string must not end with a character class\n",
      1,
    ],
    ["echo abc | tr a-c '[x*2]y'", "xxy\n", "", 0],
    ["echo abcd | tr a-d 'x[y*]z'", "xyyz\n", "", 0],
    ["echo abcd | tr a-d 'x[y*010]z'", "xyyy\n", "", 0],
    ["tr a b < docs", "", "tr: read error: Is a directory\n", 1],
    ["echo 'one, two.  three' | tr -cs '[:alnum:]' '\\n'", "one\ntwo\nthree\n", "", 0],
    ["echo 'one, two.  three' | tr -cs A-Za-z '[\\n*]'", "one\ntwo\nthree\n", "", 0],
    ["echo 'one, two.  three' | tr -d '[:punct:][:space:]'", "onetwothree", "", 0],
    ["echo 'a[b]c' | tr '[]' '()'", "a(b)c\n", "", 0],
    ["echo 'a[b]c' | tr '[=a=]' x", "x[b]c\n", "", 0],
    ["echo 'a:b' | tr '[:*2]' xy", "ayb\n", "", 0],
    ["tr '[::]' x", "", "tr: missing character class name '[::]'\n", 1],
    ["tr '[==]' x", "", "tr: missing equivalence class character '[==]'\n", 1],
    ["echo 'tab\tx' | tr '\\t' ' '", "tab x\n", "", 0],
    ["echo 'aéb' | tr -d é", "ab\n", "", 0],
    ["echo 'aéb' | tr é e", "aeeb\n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, tr], {
  "/home/alice/docs/": {},
  "/home/alice/text": "größe\n",
});

describe("tr in the game", () => {
  test.each([["cat text | tr a-z A-Z", "GRößE\n", "", 0]])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["echo 'a\\b' | tr '\\\\' /", "a/b\n", "", 0],
    ["echo a.b | tr '\\056' '\\t'", "a\tb\n", "", 0],
    ["echo abc | tr '[:lower:]' '[:upper:]' | tr -d B", "AC\n", "", 0],
    ["echo abc | tr -C 'a\\n' x", "axx\n", "", 0],
    [
      "echo abc | tr -c 'a\\n' '[:upper:]'",
      "",
      "tr: when translating with string1 longer than string2,\nthe latter string must not end with a character class\n",
      1,
    ],
    [
      "echo abc | tr '\\200-\\100' x",
      "",
      "tr: range-endpoints of '\\200-@' are in reverse collating sequence order\n",
      1,
    ],
    ["echo a | tr '[a*08]' b", "", "tr: invalid repeat count ‘08’ in [c*n] construct\n", 1],
    ["echo a | tr '[=ab' x", "x\n", "", 0],
    ["echo '[a' | tr '[a' xy", "xy\n", "", 0],
    ["echo a=a | tr '[=*2]' xy", "aya\n", "", 0],
  ])("@differential %s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["tr a b", { key: "terminal-input-not-simulated" }],
    ["cat text | tr '\\303' a", { key: "invalid-utf8-not-simulated" }],
    ["tr --help", { key: "option-not-simulated", option: "--help" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});
