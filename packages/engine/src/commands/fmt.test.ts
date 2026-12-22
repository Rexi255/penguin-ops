import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { fmt } from "./fmt";
import { testShell } from "./test-shell";

const run = testShell([echo, fmt], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/para":
    "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
  "/home/alice/pre":
    "# comment one is here with several words\n# comment two goes on here too\nint x;\n#\n# another\n   # indented\n",
  "/home/alice/tabbed":
    "\tTabbed line of text that goes on for a while and is quite long, really.\n\tNext tabbed\nplain\n\n\ta\tb\n",
  "/home/alice/empty": "",
  "/home/alice/nn": "one",
});

describe("fmt", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    [
      "fmt nofile f",
      "b 2 a 10 c 1\n",
      "fmt: cannot open 'nofile' for reading: No such file or directory\n",
      1,
    ],
    ["fmt -w x f", "", "fmt: invalid width: ‘x’\n", 1],
    ["fmt -w 3000 f", "", "fmt: invalid width: ‘3000’: Numerical result out of range\n", 1],
    ["fmt -g 80 f", "", "fmt: invalid width: ‘80’: Numerical result out of range\n", 1],
    ["fmt docs", "", "fmt: read error\n", 1],
    ["echo a b c d e f g h i | fmt -5", "a\nb c\nd e\nf g\nh i\n", "", 0],
    ["echo a b c d e f g h i | fmt -w 5", "a\nb c\nd e\nf g\nh i\n", "", 0],
    [
      "fmt f -5",
      "",
      "fmt: invalid option -- 5; -WIDTH is recognized only when it is the first\noption; use -w N instead\nTry 'fmt --help' for more information.\n",
      1,
    ],
    ["fmt -w 5 -g 9 f", "", "fmt: invalid width: ‘9’: Numerical result out of range\n", 1],
    ["fmt -g x f", "", "fmt: invalid width: ‘x’\n", 1],
    ["fmt -5x f", "", "fmt: invalid width: ‘5x’\n", 1],
    ["fmt - < docs", "", "fmt: read error\n", 1],
    [
      "fmt para",
      "This is a longer paragraph of text. It has several sentences, and some\n(parenthetical) remarks!  Does it wrap well?  Yes, it does; the lines\nare filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until\n  the line is full at last.  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -w 40 para",
      "This is a longer paragraph of text. It\nhas several sentences, and some\n(parenthetical) remarks!  Does it\nwrap well?  Yes, it does; the lines are\nfilled up to the width that was chosen\nby the user, or 75 columns.\n\n  Indented paragraph here with a number\n  of words that go on and on until the\n  line is full at last.  second line\n  of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with\n  more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -w 20 para",
      "This is a longer\nparagraph\nof text. It\nhas several\nsentences, and some\n(parenthetical)\nremarks!  Does it\nwrap well?  Yes,\nit does; the lines\nare filled up to\nthe width that was\nchosen by the user,\nor 75 columns.\n\n  Indented\n  paragraph here\n  with a number\n  of words that\n  go on and on\n  until the line\n  is full at last.\n  second line of it\nother indent now\nwith more words\n\n\n- item one is\na tagged thing\nwith text\n  that continues\n  on the next\n  line with more\n  words so that it\n  is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -w 10 para",
      "This is\na longer\nparagraph\nof\ntext. It\nhas\nseveral\nsentences,\nand some\n(parenthetical)\nremarks!\nDoes it\nwrap\nwell?\nYes, it\ndoes; the\nlines are\nfilled\nup to\nthe width\nthat was\nchosen by\nthe user,\nor 75\ncolumns.\n\n  Indented\n  paragraph\n  here\n  with a\n  number\n  of\n  words\n  that\n  go on\n  and on\n  until\n  the\n  line is\n  full at\n  last.\n  second\n  line\n  of it\nother\nindent\nnow with\nmore\nwords\n\n\n- item\none is a\ntagged\nthing\nwith text\n  that\n  continues\n  on the\n  next\n  line\n  with\n  more\n  words\n  so\n  that it\n  is long\n-\nitem two\n",
      "",
      0,
    ],
    [
      "fmt -w 1 para",
      "This\nis\na\nlonger\nparagraph\nof\ntext.\nIt\nhas\nseveral\nsentences,\nand\nsome\n(parenthetical)\nremarks!\nDoes\nit\nwrap\nwell?\nYes,\nit\ndoes;\nthe\nlines\nare\nfilled\nup\nto\nthe\nwidth\nthat\nwas\nchosen\nby\nthe\nuser,\nor\n75\ncolumns.\n\n  Indented\n  paragraph\n  here\n  with\n  a\n  number\n  of\n  words\n  that\n  go\n  on\n  and\n  on\n  until\n  the\n  line\n  is\n  full\n  at\n  last.\n  second\n  line\n  of\n  it\nother\nindent\nnow\nwith\nmore\nwords\n\n\n-\nitem\none\nis\na\ntagged\nthing\nwith\ntext\n  that\n  continues\n  on\n  the\n  next\n  line\n  with\n  more\n  words\n  so\n  that\n  it\n  is\n  long\n-\nitem\ntwo\n",
      "",
      0,
    ],
    [
      "fmt -w 0 para",
      "This\nis\na\nlonger\nparagraph\nof\ntext.\nIt\nhas\nseveral\nsentences,\nand\nsome\n(parenthetical)\nremarks!\nDoes\nit\nwrap\nwell?\nYes,\nit\ndoes;\nthe\nlines\nare\nfilled\nup\nto\nthe\nwidth\nthat\nwas\nchosen\nby\nthe\nuser,\nor\n75\ncolumns.\n\n  Indented\n  paragraph\n  here\n  with\n  a\n  number\n  of\n  words\n  that\n  go\n  on\n  and\n  on\n  until\n  the\n  line\n  is\n  full\n  at\n  last.\n  second\n  line\n  of\n  it\nother\nindent\nnow\nwith\nmore\nwords\n\n\n-\nitem\none\nis\na\ntagged\nthing\nwith\ntext\n  that\n  continues\n  on\n  the\n  next\n  line\n  with\n  more\n  words\n  so\n  that\n  it\n  is\n  long\n-\nitem\ntwo\n",
      "",
      0,
    ],
    [
      "fmt -30 para",
      "This is a longer paragraph\nof text. It has several\nsentences, and some\n(parenthetical) remarks!\nDoes it wrap well?  Yes, it\ndoes; the lines are filled up\nto the width that was chosen\nby the user, or 75 columns.\n\n  Indented paragraph here\n  with a number of words\n  that go on and on until\n  the line is full at last.\n  second line of it\nother indent now with more\nwords\n\n\n- item one is a tagged thing\nwith text\n  that continues on the next\n  line with more words so\n  that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -s para",
      "This is a longer paragraph of text. It has several sentences, and some\n(parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by\nthe user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until\n  the line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -s -w 40 para",
      "This is a longer paragraph of text. It\nhas several sentences, and some\n(parenthetical) remarks!  Does it\nwrap well?\nYes, it does; the lines are filled up\nto the width that was chosen by the\nuser, or 75 columns.\n\n  Indented paragraph here with a number\n  of words that go on and on until the\n  line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with\n  more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -u para",
      "This is a longer paragraph of text. It has several sentences, and some\n(parenthetical) remarks!  Does it wrap well?  Yes, it does; the lines\nare filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until\n  the line is full at last.  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -u -w 50 para",
      "This is a longer paragraph of text. It has\nseveral sentences, and some (parenthetical)\nremarks!  Does it wrap well?  Yes, it does;\nthe lines are filled up to the width that was\nchosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of\n  words that go on and on until the line is full\n  at last.  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more\n  words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -c para",
      "This is a longer paragraph of text. It has several sentences, and some\n(parenthetical) remarks!  Does it wrap well?  Yes, it does; the lines\nare filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until\n  the line is full at last.  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text that continues on the next line\n  with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -c -w 40 para",
      "This is a longer paragraph of text. It\nhas several sentences, and some\n(parenthetical) remarks!  Does it\nwrap well?  Yes, it does; the lines are\nfilled up to the width that was chosen\nby the user, or 75 columns.\n\n  Indented paragraph here with a number\n  of words that go on and on until the\n  line is full at last.  second line\n  of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with\n  more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -t para",
      "This is a longer paragraph of text. It has several sentences, and some\n   (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by\n   the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until\n   the line is full at last.\n  second line of it other indent now with more words\n\n\n- item one is a tagged thing with text that continues on the next line\n  with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -t -w 40 para",
      "This is a longer paragraph of text. It\n   has several sentences, and some\n   (parenthetical) remarks!  Does it\n   wrap well?\nYes, it does; the lines are filled up\n   to the width that was chosen by the\n   user, or 75 columns.\n\n  Indented paragraph here with a number\n   of words that go on and on until\n   the line is full at last.\n  second line of it other indent now\nwith more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with\n  more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -g 30 para",
      "This is a longer paragraph of\ntext. It has several sentences,\nand some (parenthetical) remarks!\nDoes it wrap well?  Yes, it does;\nthe lines are filled up to the\nwidth that was chosen by the user,\nor 75 columns.\n\n  Indented paragraph here with\n  a number of words that go on\n  and on until the line is full\n  at last.  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line\n  with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt -g 30 -w 60 para",
      "This is a longer paragraph of\ntext. It has several sentences,\nand some (parenthetical) remarks!\nDoes it wrap well?  Yes, it does;\nthe lines are filled up to the\nwidth that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with\n  a number of words that go on\n  and on until the line is full at last.  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next\n  line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fmt pre",
      "# comment one is here with several words # comment two goes on here too\nint x; # # another\n   # indented\n",
      "",
      0,
    ],
    [
      "fmt -p '#' pre",
      "# comment one is here with several words comment two goes on here too\nint x;\n#\n# another\n   # indented\n",
      "",
      0,
    ],
    [
      "fmt -p '# ' pre",
      "# comment one is here with several words comment two goes on here too\nint x;\n#\n# another\n   # indented\n",
      "",
      0,
    ],
    [
      "fmt -p '# ' -w 30 pre",
      "# comment one is here with\n# several words comment two\n# goes on here too\nint x;\n#\n# another\n   # indented\n",
      "",
      0,
    ],
    [
      "fmt -p ' #' pre",
      "# comment one is here with several words\n# comment two goes on here too\nint x;\n#\n# another\n   # indented\n",
      "",
      0,
    ],
    [
      "fmt tabbed",
      "\tTabbed line of text that goes on for a while and is quite long,\n\treally.  Next tabbed\nplain\n\n\ta\tb\n",
      "",
      0,
    ],
    [
      "fmt -w 30 tabbed",
      "\tTabbed line of\n\ttext that goes on\n\tfor a while and is\n\tquite long, really.\n\tNext tabbed\nplain\n\n\ta\tb\n",
      "",
      0,
    ],
    [
      "fmt -c -w 30 tabbed",
      "\tTabbed line of\n\ttext that goes on\n\tfor a while and is\n\tquite long, really.\n\tNext tabbed\nplain\n\n\ta\tb\n",
      "",
      0,
    ],
    ["fmt empty", "", "", 0],
    ["fmt nn", "one\n", "", 0],
    ["echo -e '\\n\\n' | fmt", "\n\n\n", "", 0],
    ["echo -e 'a.  b. c? d\\ne.\\nf' | fmt", "a.  b. c? d e.  f\n", "", 0],
    ["echo -e 'a.  b. c? d\\ne.\\nf' | fmt -u", "a.  b. c? d e.  f\n", "", 0],
    ["echo -e '   \\n a' | fmt", "\n a\n", "", 0],
    ["echo -n '  ' | fmt", "\n", "", 0],
    [
      "echo -e '(see above) and \"quoted text.\" more words here to fill the line, that is it.' | fmt -w 30",
      '(see above) and "quoted\ntext." more words here to\nfill the line, that is it.\n',
      "",
      0,
    ],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, fmt], {
  "/home/alice/docs/": {},
  "/home/alice/a": "äb c\nd\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("fmt in the game", () => {
  test.each([
    ["cat a | fmt", "äb c d\n", "", 0],
    ["fmt secret a", "äb c d\n", "fmt: cannot open 'secret' for reading: Permission denied\n", 1],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["fmt", { key: "terminal-input-not-simulated" }],
    ["fmt --help", { key: "option-not-simulated", option: "--help" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});
