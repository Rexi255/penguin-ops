import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { fold } from "./fold";
import { testShell } from "./test-shell";

const run = testShell([echo, fold], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/para":
    "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
  "/home/alice/tabbed":
    "\tTabbed line of text that goes on for a while and is quite long, really.\n\tNext tabbed\nplain\n\n\ta\tb\n",
});

describe("fold", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    ["fold -w 0 f", "", "fold: invalid number of columns: ‘0’: Numerical result out of range\n", 1],
    ["fold -w x f", "", "fold: invalid number of columns: ‘x’\n", 1],
    ["fold -w 2 f", "b \n2\na \n10\nc \n1\n", "", 0],
    ["echo hello world foo | fold -sw 8", "hello \nworld \nfoo\n", "", 0],
    ["echo helloworld foo | fold -5", "hello\nworld\n foo\n", "", 0],
    ["echo helloworld | fold -10 -w 3", "hel\nlow\norl\nd\n", "", 0],
    [
      "fold nofile docs f",
      "b 2\na 10\nc 1\n",
      "fold: nofile: No such file or directory\nfold: docs: Is a directory\n",
      1,
    ],
    ["echo -e 'a\\tb' | fold -w 8", "a\t\nb\n", "", 0],
    ["echo -e 'a\\tb' | fold -b -w 2", "a\t\nb\n", "", 0],
    ["echo -e 'a\\tb' | fold -w 4", "a\n\t\nb\n", "", 0],
    ["echo -n abc | fold -w2", "ab\nc", "", 0],
    ["fold -5x f", "", "fold: invalid number of columns: ‘5x’\n", 1],
    ["echo helloworldfoobar | fold -1 -2", "he\nll\now\nor\nld\nfo\nob\nar\n", "", 0],
    [
      "fold para",
      "This is a longer paragraph of text. It has several sentences, and some (parenthe\ntical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, \nor 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the lin\ne is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fold -s para",
      "This is a longer paragraph of text. It has several sentences, and some \n(parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, \nor 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the \nline is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
      "",
      0,
    ],
    [
      "fold -s -w 20 para",
      "This is a longer \nparagraph of text. \nIt has several \nsentences, and some \n(parenthetical) \nremarks!  Does it \nwrap well?\nYes, it does; the \nlines are filled up \nto the width that \nwas chosen by the \nuser, or 75 columns.\n\n  Indented \nparagraph here with \na number of words \nthat go on and on \nuntil the line is \nfull at last.\n  second line of it\nother indent now \nwith more words\n\n\n- item one is a \ntagged thing with \ntext\n  that continues on \nthe next line with \nmore words so that \nit is long\n- item two\n",
      "",
      0,
    ],
    [
      "fold -s -w 5 para",
      "This \nis a \nlonge\nr \nparag\nraph \nof \ntext.\n It \nhas \nsever\nal \nsente\nnces,\n and \nsome \n(pare\nnthet\nical)\n \nremar\nks!  \nDoes \nit \nwrap \nwell?\nYes, \nit \ndoes;\n the \nlines\n are \nfille\nd up \nto \nthe \nwidth\n \nthat \nwas \nchose\nn by \nthe \nuser,\n or \n75 \ncolum\nns.\n\n  \nInden\nted \nparag\nraph \nhere \nwith \na \nnumbe\nr of \nwords\n \nthat \ngo \non \nand \non \nuntil\n the \nline \nis \nfull \nat \nlast.\n  \nsecon\nd \nline \nof it\nother\n \ninden\nt \nnow \nwith \nmore \nwords\n\n\n- \nitem \none \nis a \ntagge\nd \nthing\n \nwith \ntext\n  \nthat \nconti\nnues \non \nthe \nnext \nline \nwith \nmore \nwords\n so \nthat \nit \nis \nlong\n- \nitem \ntwo\n",
      "",
      0,
    ],
    [
      "fold -w 30 tabbed",
      "\tTabbed line of text th\nat goes on for a while and is \nquite long, really.\n\tNext tabbed\nplain\n\n\ta\tb\n",
      "",
      0,
    ],
    [
      "fold -s -w 13 tabbed",
      "\t\nTabbed line \nof text that \ngoes on for \na while and \nis quite \nlong, really.\n\tNext \ntabbed\nplain\n\n\t\na\tb\n",
      "",
      0,
    ],
    ["echo -e 'ab\\b\\b\\bcd\\re' | fold -w 2", "ab\b\b\bcd\re\n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, fold], {
  "/home/alice/docs/": {},
  "/home/alice/a": "äöü\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
});

describe("fold in the game", () => {
  test.each([
    ["cat a | fold -w 2", "ä\nö\nü\n", "", 0],
    ["fold a secret", "äöü\n", "fold: secret: Permission denied\n", 1],
  ])("@differential %s counts bytes", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["fold", { key: "terminal-input-not-simulated" }],
    ["fold -w 3 a", { key: "invalid-utf8-not-simulated" }],
    ["fold --help", { key: "option-not-simulated", option: "--help" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});
