import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { unexpand } from "./unexpand";
import { testShell } from "./test-shell";

const run = testShell([echo, unexpand], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/para":
    "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
});

describe("unexpand", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    ["unexpand -t x f", "", "unexpand: tab size contains invalid character(s): ‘x’\n", 1],
    ["echo -e 'a\\n b\\t c' | unexpand -a", "a\n b\t c\n", "", 0],
    ["echo '        a       b' | unexpand", "\ta       b\n", "", 0],
    ["echo '        a       b' | unexpand -a", "\ta\tb\n", "", 0],
    ["echo '        a       b  c' | unexpand -a", "\ta\tb  c\n", "", 0],
    ["echo '        a       b  c' | unexpand -t 4", "\t\ta\t\tb  c\n", "", 0],
    ["echo '        a       b  c' | unexpand -t 4 --first-only", "\t\ta       b  c\n", "", 0],
    ["echo '        a       b  c' | unexpand -t 2,8", "\t\ta       b  c\n", "", 0],
    [
      "echo '        a       b  c' | unexpand -t 1",
      "\t\t\t\t\t\t\t\ta\t\t\t\t\t\t\tb\t\tc\n",
      "",
      0,
    ],
    ["echo '    a' | unexpand", "    a\n", "", 0],
    ["echo '            a' | unexpand", "\t    a\n", "", 0],
    ["echo -e '    \\ta' | unexpand", "\ta\n", "", 0],
    ["echo -e '    \\t  a  \\t b' | unexpand -a", "\t  a\t b\n", "", 0],
    ["echo 'abcdefg h' | unexpand -a", "abcdefg h\n", "", 0],
    ["echo 'abcdefg  h' | unexpand -a", "abcdefg\t h\n", "", 0],
    ["echo -e 'abcdefg \\th' | unexpand -a", "abcdefg\t\th\n", "", 0],
    ["echo '                  ' | unexpand -a", "\t\t  \n", "", 0],
    ["echo -n '          ' | unexpand -a", "\t  ", "", 0],
    [
      "unexpand -a para",
      "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!\t Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "unexpand -4 para",
      "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "unexpand nofile docs f",
      "b 2\na 10\nc 1\n",
      "unexpand: nofile: No such file or directory\nunexpand: docs: Is a directory\n",
      1,
    ],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, unexpand], {
  "/home/alice/docs/": {},
  "/home/alice/a": "        a\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("unexpand in the game", () => {
  test.each([
    ["cat a | unexpand | cat", "\ta\n", "", 0],
    ["unexpand secret a", "\ta\n", "unexpand: secret: Permission denied\n", 1],
    ["echo -e 'ab\\b      x' | unexpand -a", "ab\b      x\n", "", 0],
  ])("@differential %s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["unexpand", { key: "terminal-input-not-simulated" }],
    ["unexpand --help", { key: "option-not-simulated", option: "--help" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});
