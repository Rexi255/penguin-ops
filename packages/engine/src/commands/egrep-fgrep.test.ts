import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { egrep, fgrep } from "./egrep-fgrep";
import { grep } from "./grep";
import { testShell } from "./test-shell";

const FILES = { "/home/alice/log": "error 1\nwarn a+b\nerror 22\n" };

const run = testShell([egrep, fgrep, grep, cat], FILES);

// Debian may have removed the warnings from its scripts; upstream grep 3.11 writes them.
describe("egrep and fgrep @differential", () => {
  test("egrep warns and searches like grep -E", () => {
    expect(run("egrep '[0-9]{2}|a\\+' log")).toMatchObject({
      out: "warn a+b\nerror 22\n",
      err: "egrep: warning: egrep is obsolescent; using grep -E\n",
      status: 0,
    });
  });

  test("fgrep warns and searches for fixed strings", () => {
    expect(run("fgrep a+b log")).toMatchObject({
      out: "warn a+b\n",
      err: "fgrep: warning: fgrep is obsolescent; using grep -F\n",
      status: 0,
    });
  });

  test("options, pipes and exit statuses go through grep", () => {
    expect(run("cat log | egrep -c 'err|warn'").out).toBe("3\n");
    expect(run("egrep nothing log")).toMatchObject({ out: "", status: 1 });
    expect(run("fgrep x nofile")).toMatchObject({
      err: "fgrep: warning: fgrep is obsolescent; using grep -F\ngrep: nofile: No such file or directory\n",
      status: 2,
    });
  });

  test("a notice of grep stops the input", () => {
    expect(run("egrep x").notice).toEqual({ key: "terminal-input-not-simulated" });
  });

  test("without grep, the script fails", () => {
    expect(testShell([egrep], FILES)("egrep x log")).toMatchObject({
      err: expect.stringContaining("grep: not found\n") as string,
      status: 127,
    });
  });
});
