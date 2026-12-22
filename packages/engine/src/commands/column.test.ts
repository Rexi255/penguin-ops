import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { column } from "./column";
import { echo } from "./echo";
import { testShell } from "./test-shell";

const run = testShell([column, echo], {
  "/home/alice/docs/": {},
  "/home/alice/tab": "name size x\na 100\nlonger 5 end more\n\nz\n",
  "/home/alice/pw": "root:x:0\nb::2\n:c:\n",
  "/home/alice/s30":
    "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12\n13\n14\n15\n16\n17\n18\n19\n20\n21\n22\n23\n24\n25\n26\n27\n28\n29\n30\n",
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/empty": "",
  "/home/alice/para":
    "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
  "/home/alice/nn": "one",
});

describe("column", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    [
      "column -t tab",
      "name    size  x    \na       100        \nlonger  5     end  more\nz                  \n",
      "",
      0,
    ],
    ["column -t -s: pw", "root  x  0\nb        2\n      c  \n", "", 0],
    ["column -t -s: -o ' | ' pw", "root | x | 0\nb    |   | 2\n     | c | \n", "", 0],
    ["column -t -s: -N A,B,C pw", "A     B  C\nroot  x  0\nb        2\n      c  \n", "", 0],
    ["column -t -s: -N A,B,C -R B,3 pw", "A     B  C\nroot  x  0\nb        2\n      c  \n", "", 0],
    ["column -t -s: -N A,B,C -R 1 pw", "   A  B  C\nroot  x  0\n   b     2\n      c  \n", "", 0],
    [
      "column s30",
      "1\t4\t7\t10\t13\t16\t19\t22\t25\t28\n2\t5\t8\t11\t14\t17\t20\t23\t26\t29\n3\t6\t9\t12\t15\t18\t21\t24\t27\t30\n",
      "",
      0,
    ],
    [
      "column -x s30",
      "1\t2\t3\t4\t5\t6\t7\t8\t9\t10\n11\t12\t13\t14\t15\t16\t17\t18\t19\t20\n21\t22\t23\t24\t25\t26\t27\t28\t29\t30\n",
      "",
      0,
    ],
    [
      "column -c 40 s30",
      "1\t7\t13\t19\t25\n2\t8\t14\t20\t26\n3\t9\t15\t21\t27\n4\t10\t16\t22\t28\n5\t11\t17\t23\t29\n6\t12\t18\t24\t30\n",
      "",
      0,
    ],
    [
      "column -x -c 40 s30",
      "1\t2\t3\t4\t5\n6\t7\t8\t9\t10\n11\t12\t13\t14\t15\n16\t17\t18\t19\t20\n21\t22\t23\t24\t25\n26\t27\t28\t29\t30\n",
      "",
      0,
    ],
    [
      "column -c 39 s30",
      "1\t9\t17\t25\n2\t10\t18\t26\n3\t11\t19\t27\n4\t12\t20\t28\n5\t13\t21\t29\n6\t14\t22\t30\n7\t15\t23\n8\t16\t24\n",
      "",
      0,
    ],
    ["column nofile", "", "column: nofile: No such file or directory\n", 1],
    ["column docs", "", "column: read failed: Is a directory\n", 1],
    ["column -N a f", "", "column: option --table required for all --table-*\n", 1],
    ["column -R a f", "", "column: option --table required for all --table-*\n", 1],
    ["column -t -N A pw", "A\nroot:x:0\nb::2\n:c:\n", "", 0],
    ["column -t -R Q pw", "", "column: undefined column name 'Q'\n", 1],
    ["column -c x f", "", "column: invalid columns argument: 'x'\n", 1],
    ["column -c 0 f", "b 2\na 10\nc 1\n", "", 0],
    [
      "column -t -L tab",
      "name    size  x    \na       100        \nlonger  5     end  more\n                   \nz                  \n",
      "",
      0,
    ],
    ["column -L tab", "name size x\t\tlonger 5 end more\tz\na 100\t\t\t\n", "", 0],
    ["column empty", "", "", 0],
    ["column -t empty", "", "", 0],
    ["column -t -N A,B empty", "", "", 0],
    ["column -t -d -N A,B,C -s: pw", "root  x  0\nb        2\n      c  \n", "", 0],
    ["column -t -l 2 tab", "name    size x\na       100\nlonger  5 end more\nz       \n", "", 0],
    ["column -t -l 1 tab", "name size x\na 100\nlonger 5 end more\nz\n", "", 0],
    ["column -t -H 1 tab", "size  x    \n100        \n5     end  more\n           \n", "", 0],
    [
      "column -t -N a,b,c -H b tab",
      "a       c    \nname    x    \na            \nlonger  end  more\nz            \n",
      "",
      0,
    ],
    ["column -t -s: -o: pw", "root:x:0\nb   : :2\n    :c:\n", "", 0],
    ["column tab", "name size x\t\tlonger 5 end more\na 100\t\t\tz\n", "", 0],
    [
      "column -c 20 para",
      "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    ["echo -e ' a  b\\t\\tc' | column -t", "a  b  c\n", "", 0],
    ["echo -e 'a,b;c' | column -t -s ',;'", "a  b  c\n", "", 0],
    ["column -s '' -t f", "b 2\na 10\nc 1\n", "", 0],
    ["column -c 40 f pw", "b 2\t\troot:x:0\na 10\t\tb::2\nc 1\t\t:c:\n", "", 0],
    ["column -t f nofile", "b  2\na  10\nc  1\n", "column: nofile: No such file or directory\n", 0],
    [
      "column -t -c 5 tab",
      "name    size  x    \na       100        \nlonger  5     end  more\nz                  \n",
      "",
      0,
    ],
    ["column -t -O 2,1 f", "2   b\n10  a\n1   c\n", "", 0],
    ["column -t -s: -N A,B,C -O C,A pw", "C  A     B\n0  root  x\n2  b     \n         c\n", "", 0],
    ["column -t -s: -N A,B,C -H A,B -O C pw", "C\n0\n2\n\n", "", 0],
    ["column -t -l 0 pw", "", "column: columns limit must be greater than zero\n", 1],
    ["column -t -l x pw", "", "column: invalid columns limit argument: 'x'\n", 1],
    ["column -s , pw", "root:x:0\tb::2\t\t:c:\n", "", 0],
    ["column -t -H 9 pw", "", "column: undefined column name '9'\n", 1],
    ["column -t -H 0 pw", "\n\n\n", "", 0],
    [
      "column -t -R 0 tab",
      "  name  size    x  \n     a   100       \nlonger     5  end  more\n     z             \n",
      "",
      0,
    ],
    ["column -t -s: -R 3 pw", "root  x  0\nb        2\n      c  \n", "", 0],
    [
      "column para",
      "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    ["column -t -s: -N A,,C pw", "A     C  \nroot  x  0\nb        2\n      c  \n", "", 0],
    ["echo -e 'a:b:\\nc' | column -t -s:", "a  b  \nc     \n", "", 0],
    ["echo -e ':a' | column -t -s:", "  a\n", "", 0],
    ["echo -e ':::' | column -t -s:", "      \n", "", 0],
    ["echo -e 'a  b' | column -t -l 5", "a  b\n", "", 0],
    ["echo -e 'a b  c d' | column -t -l 2", "a  b  c d\n", "", 0],
    ["echo 'x y' | column", "x y\n", "", 0],
    ["column f nofile", "b 2\ta 10\tc 1\n", "column: nofile: No such file or directory\n", 1],
    ["column nofile f", "b 2\ta 10\tc 1\n", "column: nofile: No such file or directory\n", 1],
    [
      "column -t nofile docs",
      "",
      "column: nofile: No such file or directory\ncolumn: read failed: Is a directory\n",
      1,
    ],
    ["column -t f docs", "", "column: read failed: Is a directory\n", 1],
    ["column docs f", "", "column: read failed: Is a directory\n", 1],
    ["column -t -s: -N A,B,C -R 3 pw", "A     B  C\nroot  x  0\nb        2\n      c  \n", "", 0],
    ["echo -e 'a:b:c:d' | column -t -s: -l 2", "a  b:c:d\n", "", 0],
    ["echo -e 'a:' | column -t -s: -l 2", "a  \n", "", 0],
    ["echo -e 'a ' | column -t", "a\n", "", 0],
    ["column -L -t -s: pw nn", "root  x  0\nb        2\n      c  \none      \n", "", 0],
    ["column -t -s: -R 4 pw", "", "column: undefined column name '4'\n", 1],
    ["column -t -s: -N A,B,C -R -1 pw", "A     B  C\nroot  x  0\nb        2\n      c  \n", "", 0],
    ["column -t -s: -N A,B,C -H A -R A,C pw", "B  C\nx  0\n   2\nc  \n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, column, echo], {
  "/home/alice/docs/": {},
  "/home/alice/a": "name größe\nä 10\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("column in the game", () => {
  test.each([
    ["cat a | column -t | cat", "name  größe\nä     10\n", "", 0],
    ["column secret", "", "column: secret: Permission denied\n", 1],
    ["column -t -N a,b -R b a", "a         b\nname  größe\nä        10\n", "", 0],
    [
      "column -Q a",
      "",
      "column: invalid option -- 'Q'\nTry 'column --help' for more information.\n",
      1,
    ],
  ])("@differential %s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["column", { key: "terminal-input-not-simulated" }],
    ["column -t -T 1 a", { key: "option-not-simulated", option: "-T" }],
    ["column -J a", { key: "option-not-simulated", option: "-J" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});
