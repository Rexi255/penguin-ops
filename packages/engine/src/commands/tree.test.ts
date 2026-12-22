import { describe, expect, test } from "vitest";

import { START, testShell, testWorld } from "./files-testing";
import { tree } from "./tree";

const run = testShell(
  testWorld({
    "/home/alice/docs/b.txt": { content: "b", mtime: START - 5000 },
    "/home/alice/docs/A.md": "a",
    "/home/alice/docs/.hidden": "",
    "/home/alice/docs/old/x.log": { content: "x".repeat(2000), mode: 0o755 },
    "/home/alice/docs/old/deep/y.log": "y".repeat(20_000),
    "/home/alice/docs/zoo/": {},
    "/home/alice/shut/closed/": { owner: "root", mode: 0o700 },
  }),
  [tree],
);

/** `text` with the no-break spaces that tree writes after `│`. */
function lines(...text: readonly string[]): string {
  return `${text.join("\n").replaceAll("│  ", "│\u00a0\u00a0")}\n`;
}

describe("tree", () => {
  test("draws the tree of a directory", () => {
    expect(run("tree docs")).toMatchObject({
      out: lines(
        "docs",
        "├── A.md",
        "├── b.txt",
        "├── old",
        "│   ├── deep",
        "│   │   └── y.log",
        "│   └── x.log",
        "└── zoo",
        "",
        "4 directories, 4 files",
      ),
      err: "",
      status: 0,
    });
  });

  test.each([
    [
      "cd docs; tree -L 1 -a",
      [
        ".",
        "├── A.md",
        "├── b.txt",
        "├── .hidden",
        "├── old",
        "└── zoo",
        "",
        "3 directories, 3 files",
      ],
    ],
    ["tree -L1 -d docs", ["docs", "├── old", "└── zoo", "", "3 directories"]],
    ["tree -dfi docs", ["docs", "docs/old", "docs/old/deep", "docs/zoo", "", "4 directories"]],
    ["tree -rL 1 docs --noreport", ["docs", "├── zoo", "├── old", "├── b.txt", "└── A.md"]],
    ["tree -tL 1 --noreport docs", ["docs", "├── b.txt", "├── A.md", "├── old", "└── zoo"]],
    [
      "tree --dirsfirst -L 1 --noreport docs",
      ["docs", "├── old", "├── zoo", "├── A.md", "└── b.txt"],
    ],
    ["tree --filesfirst -FL 1 --noreport docs/old", ["docs/old/", "├── x.log*", "└── deep/"]],
    ["tree -U -L 1 --noreport docs", ["docs", "├── b.txt", "├── A.md", "├── old", "└── zoo"]],
    [
      "tree -P '*.log|*.md' --prune docs",
      [
        "docs",
        "├── A.md",
        "└── old",
        "    ├── deep",
        "    │   └── y.log",
        "    └── x.log",
        "",
        "3 directories, 3 files",
      ],
    ],
    ["tree -I 'old|*.md' docs", ["docs", "├── b.txt", "└── zoo", "", "2 directories, 1 file"]],
    ["tree -n -- docs/zoo", ["docs/zoo", "", "0 directories, 0 files"]],
    ["tree docs/b.txt", ["docs/b.txt", "", "0 directories, 1 file"]],
  ])("%s @differential", (input, expected) => {
    expect(run(input)).toMatchObject({ out: lines(...expected), err: "", status: 0 });
  });

  test("shows details in brackets", () => {
    expect(run("tree -pugsD --noreport docs/old/deep").out).toBe(
      lines(
        "[drwxr-xr-x alice    alice           4096 Nov 14 22:13]  docs/old/deep",
        "└── [-rw-r--r-- alice    alice          20000 Nov 14 22:13]  y.log",
      ),
    );
    expect(run("tree -h --noreport docs/old").out).toBe(
      lines("[4.0K]  docs/old", "├── [4.0K]  deep", "│   └── [ 20K]  y.log", "└── [2.0K]  x.log"),
    );
    expect(run("tree -h --noreport docs/b.txt").out).toBe("[   1]  docs/b.txt\n");
  });

  test("marks directories it cannot open", () => {
    expect(run("tree shut nope")).toMatchObject({
      out: lines(
        "shut",
        "└── closed  [error opening dir]",
        "nope  [error opening dir]",
        "",
        "2 directories, 0 files",
      ),
      status: 2,
    });
  });

  test.each([
    ["tree -L 0", "Invalid level, must be greater than 0."],
    ["tree -L", "Missing argument to -L option."],
    ["tree -y", "Invalid argument -`y'."],
    ["tree --foo", "Invalid argument `--foo'."],
  ])("%s fails @differential", (input, message) => {
    expect(run(input)).toMatchObject({ out: "", err: `tree: ${message}\n`, status: 1 });
  });

  test("does not simulate every option", () => {
    expect(run("tree -J").notice).toMatchObject({ option: "-J" });
    expect(run("tree --filelimit=3").notice).toMatchObject({ option: "--filelimit" });
  });
});
