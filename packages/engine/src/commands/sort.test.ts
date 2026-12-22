import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { sort } from "./sort";
import { testShell } from "./test-shell";

const run = testShell([echo, sort], {
  "/home/alice/docs/": {},
  "/home/alice/f": "b 2\na 10\nc 1\n",
  "/home/alice/un": "x\nb\na\n",
  "/home/alice/u1": "a\nb\n",
});

describe("sort", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    ["sort nofile", "", "sort: cannot read: nofile: No such file or directory\n", 2],
    ["sort -c nofile", "", "sort: open failed: nofile: No such file or directory\n", 2],
    ["sort docs", "", "sort: read failed: docs: Is a directory\n", 2],
    ["sort -c f f", "", "sort: extra operand 'f' not allowed with -c\n", 2],
    ["sort -c un", "", "sort: un:2: disorder: b\n", 1],
    ["sort -C un", "", "", 1],
    ["sort -c - < un", "", "sort: -:2: disorder: b\n", 1],
    ["sort -k 0 f", "", "sort: field number is zero: invalid field specification ‘0’\n", 2],
    [
      "sort -k 1x f",
      "",
      "sort: stray character in field spec: invalid field specification ‘1x’\n",
      2,
    ],
    ["sort -k x f", "", "sort: invalid number at field start: invalid count at start of ‘x’\n", 2],
    ["sort -k 1.0 f", "", "sort: character offset is zero: invalid field specification ‘1.0’\n", 2],
    ["sort -k 1,x f", "", "sort: invalid number after ',': invalid count at start of ‘x’\n", 2],
    ["sort -t ab f", "", "sort: multi-character tab ‘ab’\n", 2],
    ["sort -t '' f", "", "sort: empty tab\n", 2],
    ["sort -t a -t b f", "", "sort: incompatible tabs\n", 2],
    ["sort -nM f", "", "sort: options '-Mn' are incompatible\n", 2],
    ["sort -k 1nd f", "", "sort: options '-dn' are incompatible\n", 2],
    ["sort -bnhr f", "", "sort: options '-hn' are incompatible\n", 2],
    [
      "sort --sort=foo f",
      "",
      "sort: invalid argument ‘foo’ for ‘--sort’\nValid arguments are:\n  - ‘general-numeric’\n  - ‘human-numeric’\n  - ‘month’\n  - ‘numeric’\n  - ‘random’\n  - ‘version’\nTry 'sort --help' for more information.\n",
      1,
    ],
    [
      "sort --check=foo f",
      "",
      "sort: invalid argument ‘foo’ for ‘--check’\nValid arguments are:\n  - ‘quiet’, ‘silent’\n  - ‘diagnose-first’\nTry 'sort --help' for more information.\n",
      1,
    ],
    ["sort -o nodir/x f", "", "sort: open failed: nodir/x: No such file or directory\n", 2],
    ["sort -o a -o b f", "", "sort: multiple output files specified\n", 2],
    ["sort -cC f", "", "sort: options '-cC' are incompatible\n", 2],
    ["sort -c -o x f", "", "sort: options '-co' are incompatible\n", 2],
    [
      "sort --sort= f",
      "",
      "sort: ambiguous argument ‘’ for ‘--sort’\nValid arguments are:\n  - ‘general-numeric’\n  - ‘human-numeric’\n  - ‘month’\n  - ‘numeric’\n  - ‘random’\n  - ‘version’\nTry 'sort --help' for more information.\n",
      1,
    ],
    ["sort -k 1. f", "", "sort: invalid number after '.': invalid count at start of ‘’\n", 2],
    ["sort -k 1,2.0 f", "a 10\nb 2\nc 1\n", "", 0],
    ["sort --sort=n f", "a 10\nb 2\nc 1\n", "", 0],
    ["sort -k 99999999999999999999 f", "a 10\nb 2\nc 1\n", "", 0],
    ["sort -k 2 f", "c 1\na 10\nb 2\n", "", 0],
    ["sort -k 2n f", "c 1\nb 2\na 10\n", "", 0],
    ["sort -k 2,2nr f", "a 10\nb 2\nc 1\n", "", 0],
    ["sort -r f", "c 1\nb 2\na 10\n", "", 0],
    ["sort -rn -k2 f", "a 10\nb 2\nc 1\n", "", 0],
    ["sort -u f f", "a 10\nb 2\nc 1\n", "", 0],
    ["sort -m f u1", "a\nb\nb 2\na 10\nc 1\n", "", 0],
    ["sort -m u1 un", "a\nb\nx\nb\na\n", "", 0],
    [
      "echo -e '10 x\\n9 y\\n-3 z\\n0.5\\n.25\\n-0\\nabc\\n 7\\n1e3\\n+5\\n-.5\\n0x1f\\ninf\\n-inf\\nnan' | sort -g",
      "abc\nnan\n-inf\n-3 z\n-.5\n-0\n.25\n0.5\n+5\n 7\n9 y\n10 x\n0x1f\n1e3\ninf\n",
      "",
      0,
    ],
    [
      "echo -e '10K\\n9M\\n1G\\n500\\n2k\\n-1K\\n-1M\\n0K\\n1.5K\\n1T x\\n12' | sort -h",
      "-1M\n-1K\n0K\n12\n500\n1.5K\n2k\n10K\n9M\n1G\n1T x\n",
      "",
      0,
    ],
    [
      "echo -e '10K\\n9M\\n1G\\n500\\n2k\\n-1K\\n-1M\\n0K\\n1.5K\\n1T x\\n12' | sort -hr",
      "1T x\n1G\n9M\n10K\n2k\n1.5K\n500\n12\n0K\n-1K\n-1M\n",
      "",
      0,
    ],
    [
      "echo -e 'feb 1\\nJAN 2\\nfoo\\nDecember\\n mar\\nxjan' | sort -M",
      "foo\nxjan\nJAN 2\nfeb 1\n mar\nDecember\n",
      "",
      0,
    ],
    [
      "echo -e 'file10.txt\\nfile2.txt\\nfile1.10\\nfile1.9\\nfile1.9.tar.gz\\n1.0~rc1\\n1.0\\n1.0.1\\n.hid\\n.\\n..\\na\\nab1c\\nab01c\\nfile2.tar.gz\\nfile2' | sort -V",
      ".\n..\n.hid\n1.0~rc1\n1.0\n1.0.1\na\nab01c\nab1c\nfile1.9\nfile1.9.tar.gz\nfile1.10\nfile2\nfile2.tar.gz\nfile2.txt\nfile10.txt\n",
      "",
      0,
    ],
    ["echo -e 'a b\\na a\\nb\\nc a' | sort -k1,1 -s -r", "c a\nb\na b\na a\n", "", 0],
    [
      "echo -e 'x:3:b\\ny:1:a\\nz:2:c\\nw:10:d' | sort -t: -k2,2n",
      "y:1:a\nz:2:c\nx:3:b\nw:10:d\n",
      "",
      0,
    ],
    [
      "echo -e 'x:3:b\\ny:1:a\\nz:2:c\\nw:10:d' | sort -t: -k2",
      "w:10:d\ny:1:a\nz:2:c\nx:3:b\n",
      "",
      0,
    ],
    [
      "echo -e 'x:3:b\\ny:1:a\\nz:2:c\\nw:10:d' | sort -t: -k2,2 -u",
      "y:1:a\nw:10:d\nz:2:c\nx:3:b\n",
      "",
      0,
    ],
    [
      "echo -e 'x:3:b\\ny:1:a\\nz:2:c\\nw:10:d' | sort -t: -k 1.2,2n",
      "w:10:d\nx:3:b\ny:1:a\nz:2:c\n",
      "",
      0,
    ],
    ["echo -e 'a   3\\nb 2\\nc  1' | sort -k2b", "c  1\nb 2\na   3\n", "", 0],
    ["echo -e 'a   3\\nb 2\\nc  1' | sort -b -k2,2", "c  1\nb 2\na   3\n", "", 0],
    ["echo -e 'a   31\\nb 22\\nc  13' | sort -k2.2b,2.2b", "a   31\nb 22\nc  13\n", "", 0],
    ["echo -e 'a   31\\nb 22\\nc  13' | sort -k2.3,2.3", "a   31\nc  13\nb 22\n", "", 0],
    ["echo -e 'b\\na\\nb\\na' | sort -c -u", "", "sort: -:2: disorder: a\n", 1],
    ["echo -e 'a\\na' | sort -c -u", "", "sort: -:2: disorder: a\n", 1],
    ["echo -e 'a\\na\\nb' | sort -uC", "", "", 1],
    ["echo -e 'c,1\\nb,2\\na,3' | sort -t, -k2,2nr", "a,3\nb,2\nc,1\n", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell([cat, echo, sort], {
  "/home/alice/docs/": {},
  "/home/alice/names": "bob\nAlice\ncarol\nalice\nÄrger\nzoe\nBob\n",
  "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
  "/home/alice/list": "b\na\n",
  "/home/alice/zero": "b\u0000a\u0000",
  "/home/alice/wide": "x ä2\ny a1\n",
  "/home/alice/num": "1,000\n999\n-1\n-0\n+5\nabc\n",
});

describe("sort in the game", () => {
  test.each([
    ["sort names", "alice\nAlice\nÄrger\nbob\nBob\ncarol\nzoe\n", "", 0],
    ["sort -f names", "alice\nAlice\nÄrger\nbob\nBob\ncarol\nzoe\n", "", 0],
    ["sort -fu names", "Alice\nÄrger\nbob\ncarol\nzoe\n", "", 0],
    ["sort -n num", "-1\n-0\n+5\nabc\n999\n1,000\n", "", 0],
    ["sort -k2.2 wide", "y a1\nx ä2\n", "", 0],
    ["sort -k1,1.1 wide", "x ä2\ny a1\n", "", 0],
  ])("@differential %s sorts by the collation of the English locale", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["sort secret", "", "sort: cannot read: secret: Permission denied\n", 2],
    ["sort -k2.3,2.3n wide", "x ä2\ny a1\n", "", 0],
    ["sort list | cat", "a\nb\n", "", 0],
    ["cat list | sort - list", "a\na\nb\nb\n", "", 0],
    ["sort -o list list; cat list", "a\nb\n", "", 0],
    ["sort list -o new; cat new", "a\nb\n", "", 0],
    ["sort -o new docs", "", "sort: read failed: docs: Is a directory\n", 2],
    ["sort docs -c", "", "sort: read failed: docs: Is a directory\n", 2],
    ["sort -o secret list", "", "sort: open failed: secret: Permission denied\n", 2],
    ["sort -z zero", "a\u0000b\u0000", "", 0],
    ["sort -t '\\0' -k2 list", "a\nb\n", "", 0],
    ["echo -e 'b-a\\nb a\\nab' | sort -d", "ab\nb a\nb-a\n", "", 0],
    ["echo -e 'b\\x01\\na' | sort -i", "a\nb\u0001\n", "", 0],
    ["echo -e 'a 1\\nb 1\\nc 0' | sort -s -k2,2", "c 0\na 1\nb 1\n", "", 0],
    ["echo -e 'a\\na\\nb' | sort -mu - list", "a\nb\na\n", "", 0],
    ["sort --check=silent list", "", "", 1],
    [
      "sort --foo list",
      "",
      "sort: unrecognized option '--foo'\nTry 'sort --help' for more information.\n",
      2,
    ],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["sort", { key: "terminal-input-not-simulated" }],
    ["sort -c", { key: "terminal-input-not-simulated" }],
    ["sort --parallel=2 list", { key: "option-not-simulated", option: "--parallel" }],
    ["sort +1 list", { key: "option-not-simulated", option: "+1" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });

  test("-R groups equal lines in a random order that the game time decides", () => {
    const { out } = more("echo -e 'a\\nb\\nc\\na\\nb\\nd' | sort -R");
    expect(out.split("\n").filter(Boolean).sort()).toEqual(["a", "a", "b", "b", "c", "d"]);
    expect(out).toMatch(/a\na\n/u);
    expect(out).toMatch(/b\nb\n/u);
    expect(more("echo -e 'a\\nb\\nc\\na\\nb\\nd' | sort -R").out).toBe(out);
  });
});
