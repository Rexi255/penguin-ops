import { describe, expect, test } from "vitest";

import { testShell, testWorld } from "./files-testing";
import { realpath } from "./realpath";

const run = testShell(
  testWorld({
    "/home/alice/docs/a.txt": "a",
    "/srv/closed/": { mode: 0o700 },
  }),
  [realpath],
);

describe("realpath", () => {
  test.each([
    ["realpath docs/a.txt", "/home/alice/docs/a.txt\n"],
    ["realpath .", "/home/alice\n"],
    ["realpath docs/../docs//a.txt", "/home/alice/docs/a.txt\n"],
    ["realpath docs/new.txt", "/home/alice/docs/new.txt\n"],
    ["realpath new/", "/home/alice/new\n"],
    ["realpath -E new", "/home/alice/new\n"],
    ["realpath -e docs", "/home/alice/docs\n"],
    ["realpath -m a/b/../c", "/home/alice/a/c\n"],
    ["realpath -m /a/./b", "/a/b\n"],
    ["realpath -sLP docs", "/home/alice/docs\n"],
    ["realpath -z docs /", "/home/alice/docs\0/\0"],
    ["realpath --relative-to=docs /etc", "../../../etc\n"],
    ["realpath --relative-to=/ docs", "home/alice/docs\n"],
    ["realpath --relative-to=docs docs docs/a.txt", ".\na.txt\n"],
    ["realpath --relative-base=. docs /etc", "docs\n/etc\n"],
    ["realpath --relative-to=docs --relative-base=. docs/a.txt", "a.txt\n"],
    ["realpath --relative-to=/etc --relative-base=. docs/a.txt", "/home/alice/docs/a.txt\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test.each([
    ["realpath nope/x", "nope/x: No such file or directory"],
    ["realpath -e nope", "nope: No such file or directory"],
    ["realpath ''", "'': No such file or directory"],
    ["realpath docs/a.txt/", "docs/a.txt/: Not a directory"],
    ["realpath /srv/closed/x", "/srv/closed/x: Permission denied"],
    ["realpath --relative-to=nope/x docs", "nope/x: No such file or directory"],
    ["realpath -e --relative-to=docs/a.txt docs", "docs/a.txt: Not a directory"],
    [
      "realpath --relative-to=docs --relative-base=nope/x docs",
      "nope/x: No such file or directory",
    ],
    ["realpath", "missing operand\nTry 'realpath --help' for more information."],
  ])("%s fails", (input, message) => {
    expect(run(input)).toMatchObject({ out: "", err: `realpath: ${message}\n`, status: 1 });
  });

  test("goes on after an error and keeps quiet with -q", () => {
    expect(run("realpath -q nope/x docs")).toMatchObject({
      out: "/home/alice/docs\n",
      err: "",
      status: 1,
    });
  });
});
