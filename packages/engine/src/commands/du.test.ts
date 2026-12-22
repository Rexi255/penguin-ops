import { describe, expect, test } from "vitest";

import { du } from "./du";
import { testShell, testWorld } from "./files-testing";

const run = testShell(
  testWorld({
    "/home/alice/docs/a.txt": "a",
    "/home/alice/docs/empty": "",
    "/home/alice/docs/sub/big.log": "x".repeat(10_000),
    "/home/alice/docs/closed/": { owner: "root", mode: 0o700 },
  }),
  [du],
);

describe("du", () => {
  test.each([
    ["du docs", "16\tdocs/sub\n4\tdocs/closed\n28\tdocs\n"],
    ["cd docs; du", "16\t./sub\n4\t./closed\n28\t.\n"],
    ["du -a docs/sub", "12\tdocs/sub/big.log\n16\tdocs/sub\n"],
    ["du docs/a.txt docs/empty", "4\tdocs/a.txt\n0\tdocs/empty\n"],
    ["du -sh docs", "28K\tdocs\n"],
    ["du -d 0 docs/", "28\tdocs/\n"],
    ["du --max-depth=1 -h docs", "16K\tdocs/sub\n4.0K\tdocs/closed\n28K\tdocs\n"],
    ["du -b docs/sub/big.log", "10000\tdocs/sub/big.log\n"],
    [
      "du -h --apparent-size docs/sub/big.log docs/a.txt",
      "9.8K\tdocs/sub/big.log\n1\tdocs/a.txt\n",
    ],
    ["du --si docs/sub/big.log", "13k\tdocs/sub/big.log\n"],
    ["du -m docs/a.txt", "1\tdocs/a.txt\n"],
    ["du -mk docs/a.txt", "4\tdocs/a.txt\n"],
    ["du -BM docs/a.txt", "1M\tdocs/a.txt\n"],
    ["du -B 512 docs/a.txt", "8\tdocs/a.txt\n"],
    ["du -c docs/a.txt docs/sub", "4\tdocs/a.txt\n16\tdocs/sub\n20\ttotal\n"],
    ["du -s docs docs/sub docs", "28\tdocs\n"],
    ["du -S docs", "16\tdocs/sub\n4\tdocs/closed\n8\tdocs\n"],
    ["du -0 docs/a.txt", "4\tdocs/a.txt\0"],
    ["du --exclude='*.log' --exclude=closed docs", "4\tdocs/sub\n12\tdocs\n"],
    ["du -ax --exclude=docs/sub docs/sub docs/a.txt", "4\tdocs/a.txt\n"],
  ])("%s", (input, out) => {
    expect(run(`cd /home/alice; ${input}`, "root")).toMatchObject({ out, err: "", status: 0 });
  });

  test("does not count the apparent size of directories @differential", () => {
    expect(run("du -sb /home/alice/docs", "root").out).toBe("10001\t/home/alice/docs\n");
  });

  test("counts a directory it cannot read", () => {
    expect(run("du docs")).toMatchObject({
      out: "16\tdocs/sub\n4\tdocs/closed\n28\tdocs\n",
      err: "du: cannot read directory 'docs/closed': Permission denied\n",
      status: 1,
    });
  });

  test("only warns about -s with -d 0", () => {
    expect(run("du -s -d 0 docs/sub")).toMatchObject({
      out: "16\tdocs/sub\n",
      err: "du: warning: summarizing is the same as using --max-depth=0\n",
      status: 0,
    });
  });

  test.each([
    ["du nope", "cannot access 'nope': No such file or directory\n"],
    ["du -sa", "cannot both summarize and show all entries\nTRY"],
    ["du -s -d 2", "warning: summarizing conflicts with --max-depth=2\nTRY"],
    ["du -d x", "invalid maximum depth ‘x’\nTRY"],
    ["du -B x", "invalid -B argument 'x'\n"],
    ["du --block-size=1x", "invalid suffix in --block-size argument '1x'\n"],
  ])("%s fails", (input, message) => {
    const err = message.replace("TRY", "Try 'du --help' for more information.\n");
    expect(run(input)).toMatchObject({ out: "", err: `du: ${err}`, status: 1 });
  });
});
