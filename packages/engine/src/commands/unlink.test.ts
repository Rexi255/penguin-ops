import { expect, test } from "vitest";

import { testShell, testWorld } from "./files-testing";
import { unlink } from "./unlink";

const run = testShell(
  testWorld({
    "/home/alice/a.txt": { mode: 0o444 },
    "/home/alice/docs/": {},
    "/srv/data.txt": "x",
    "/tmp/bob.txt": { owner: "bob" },
  }),
  [unlink],
);

test("removes a file without a question", () => {
  const result = run("unlink a.txt");
  expect(result).toMatchObject({ out: "", err: "", status: 0 });
  expect(result.node("/home/alice/a.txt")).toBeUndefined();
});

test.each([
  ["unlink nope", "cannot unlink 'nope': No such file or directory\n"],
  ["unlink docs", "cannot unlink 'docs': Is a directory\n"],
  ["unlink a.txt/x", "cannot unlink 'a.txt/x': Not a directory\n"],
  ["unlink /srv/data.txt", "cannot unlink '/srv/data.txt': Permission denied\n"],
  ["unlink /tmp/bob.txt", "cannot unlink '/tmp/bob.txt': Operation not permitted\n"],
  ["unlink", "missing operand\nTry 'unlink --help' for more information.\n"],
  ["unlink a b", "extra operand ‘b’\nTry 'unlink --help' for more information.\n"],
])("%s fails", (input, message) => {
  expect(run(input)).toMatchObject({ out: "", err: `unlink: ${message}`, status: 1 });
});
