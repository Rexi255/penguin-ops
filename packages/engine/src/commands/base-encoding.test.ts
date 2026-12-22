import { describe, expect, test } from "vitest";

import { base32, base64 } from "./base-encoding";
import { cat } from "./cat";
import { echo } from "./echo";
import { testShell } from "./test-shell";

const run = testShell([base32, base64, echo], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/para":
    "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
  "/home/alice/empty": "",
});

describe("base-encoding", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    ["base64 nofile", "", "base64: nofile: No such file or directory\n", 1],
    ["base64 docs", "", "base64: read error: Is a directory\n", 1],
    ["base64 a b", "", "base64: extra operand ‘b’\nTry 'base64 --help' for more information.\n", 1],
    ["base64 -w x f", "", "base64: invalid wrap size: ‘x’\n", 1],
    ["base64 -w -1 f", "", "base64: invalid wrap size: ‘-1’\n", 1],
    ["base64 f", "YiAyCmEgMTAKYyAxCg==\n", "", 0],
    ["base64 -w 5 f", "YiAyC\nmEgMT\nAKYyA\nxCg==\n", "", 0],
    ["base64 -w0 f", "YiAyCmEgMTAKYyAxCg==", "", 0],
    ["echo 'a*Gk=' | base64 -d", "", "base64: invalid input\n", 1],
    ["echo 'a*Gk=' | base64 -di", "hi", "", 0],
    ["echo aGk=aGk= | base64 -d", "hihi", "", 0],
    ["echo aGkK aGk= | base64 -d", "hi\n", "base64: invalid input\n", 1],
    ["echo -e 'aG\\nk=' | base64 -d", "hi", "", 0],
    ["base32 f", "MIQDECTBEAYTACTDEAYQU===\n", "", 0],
    [
      "base64 para",
      "VGhpcyBpcyBhIGxvbmdlciBwYXJhZ3JhcGggb2YgdGV4dC4gSXQgaGFzIHNldmVyYWwgc2VudGVu\nY2VzLCBhbmQgc29tZSAocGFyZW50aGV0aWNhbCkgcmVtYXJrcyEgIERvZXMgaXQgd3JhcCB3ZWxs\nPwpZZXMsIGl0IGRvZXM7IHRoZSBsaW5lcyBhcmUgZmlsbGVkIHVwIHRvIHRoZSB3aWR0aCB0aGF0\nIHdhcyBjaG9zZW4gYnkgdGhlIHVzZXIsIG9yIDc1IGNvbHVtbnMuCgogIEluZGVudGVkIHBhcmFn\ncmFwaCBoZXJlIHdpdGggYSBudW1iZXIgb2Ygd29yZHMgdGhhdCBnbyBvbiBhbmQgb24gdW50aWwg\ndGhlIGxpbmUgaXMgZnVsbCBhdCBsYXN0LgogIHNlY29uZCBsaW5lIG9mIGl0Cm90aGVyIGluZGVu\ndCBub3cgd2l0aCBtb3JlIHdvcmRzCgoKLSBpdGVtIG9uZSBpcyBhIHRhZ2dlZCB0aGluZyB3aXRo\nIHRleHQKICB0aGF0IGNvbnRpbnVlcyBvbiB0aGUgbmV4dCBsaW5lIHdpdGggbW9yZSB3b3JkcyBz\nbyB0aGF0IGl0IGlzIGxvbmcKLSBpdGVtIHR3bwo=\n",
      "",
      0,
    ],
    [
      "base64 para | base64 -d",
      "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "base32 para | base32 -d",
      "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    ["echo NBUQ==== | base32 -d", "hi", "", 0],
    ["echo nbuq==== | base32 -d", "", "base32: invalid input\n", 1],
    ["base64 empty", "", "", 0],
    ["echo aGkKaG=| base64 -d", "hi\nh", "base64: invalid input\n", 1],
    ["echo aGk===| base64 -d", "hi", "base64: invalid input\n", 1],
    ["echo '====' | base64 -d", "", "base64: invalid input\n", 1],
    ["echo 'a===' | base64 -d", "", "base64: invalid input\n", 1],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([base32, base64, cat, echo], {
  "/home/alice/docs/": {},
  "/home/alice/a": "größe\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("base64 and base32 in the game", () => {
  test.each([
    ["cat a | base64", "Z3LDtsOfZQo=\n", "", 0],
    ["cat a | base64 | base64 -d", "größe\n", "", 0],
    ["base64 secret", "", "base64: secret: Permission denied\n", 1],
    ["base32 -w 4 a | base32 --decode", "größe\n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["echo aGk | base64 -d", "hi", "", 0],
    ["echo NBUQ | base32 -d", "hi", "", 0],
    ["echo aGl= | base64 -d", "hi", "base64: invalid input\n", 1],
    ["echo aG= | base64 -d", "h", "base64: invalid input\n", 1],
  ])("@differential %s follows coreutils 9.5 and later", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["base64", { key: "terminal-input-not-simulated" }],
    ["echo /w== | base64 -d", { key: "invalid-utf8-not-simulated" }],
    ["base64 --help", { key: "option-not-simulated", option: "--help" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});
