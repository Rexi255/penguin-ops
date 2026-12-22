import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { cd } from "./cd";
import { echo } from "./echo";
import { env } from "./env";
import { exportCommand } from "./export";
import { printenv } from "./printenv";
import { pwd } from "./pwd";
import { testShell } from "./test-shell";

const run = testShell([env, printenv, exportCommand, echo, cat, cd, pwd], {
  "/closed/": { mode: 0o700 },
  "/file": "x",
});

const LOGIN =
  "SHELL=/bin/bash\nPWD=/home/alice\nLOGNAME=alice\nHOME=/home/alice\nTERM=xterm-256color\n" +
  "USER=alice\nPATH=/usr/local/bin:/usr/bin:/bin:/usr/local/games:/usr/games\n";

describe("env", () => {
  test("@differential writes the environment", () => {
    expect(run("env")).toMatchObject({ out: `${LOGIN}_=/usr/bin/env\n`, status: 0 });
    expect(run("x=1; export y=2; env | cat").out).toBe(`${LOGIN}y=2\n_=/usr/bin/env\n`);
    expect(run("x=1 env").out).toContain("x=1\n");
    expect(run("cd /; env").out).toContain("OLDPWD=/home/alice\n");
  });

  test.each([
    ["env -i", ""],
    ["env - x=1 y=a=b", "x=1\ny=a=b\n"],
    ["env -i -0 x=1", "x=1\0"],
    ["env -i x=1 printenv", "x=1\n"],
    ["env x=1 printenv x _", "1\n/usr/bin/env\n"],
    ["env -u HOME printenv HOME USER", "alice\n"],
    ["env -C / pwd", "/\n"],
    ["env --chdir=.. env -i echo hi", "hi\n"],
    ["echo hi | env cat", "hi\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "" });
  });

  test("the changes stay in the child", () => {
    expect(run("env x=1 echo a; echo [$x]").out).toBe("a\n[]\n");
  });

  test.each([
    ["env nope", 127, "env: ‘nope’: No such file or directory\n"],
    ["env cd /", 127, "env: ‘cd’: No such file or directory\n"],
    ["env cat /nope", 1, "cat: /nope: No such file or directory\n"],
    ["env -u a=b", 125, "env: cannot unset ‘a=b’: Invalid argument\n"],
    [
      "env -C /nope pwd",
      125,
      "env: cannot change directory to ‘/nope’: No such file or directory\n",
    ],
    ["env -C /file pwd", 125, "env: cannot change directory to ‘/file’: Not a directory\n"],
    ["env -C /closed pwd", 125, "env: cannot change directory to ‘/closed’: Permission denied\n"],
    [
      "env -C /",
      125,
      "env: must specify command with --chdir (-C)\nTry 'env --help' for more information.\n",
    ],
    [
      "env -0 echo",
      125,
      "env: cannot specify --null (-0) with command\nTry 'env --help' for more information.\n",
    ],
    ["env -x", 125, "env: invalid option -- 'x'\nTry 'env --help' for more information.\n"],
  ])("%s fails with %i", (input, status, err) => {
    expect(run(input)).toMatchObject({ out: "", err, status });
  });

  test("notices", () => {
    expect(run("env -S 'a b'").notice).toEqual({ key: "option-not-simulated", option: "-S" });
    expect(run("env cat").notice).toEqual({ key: "terminal-input-not-simulated" });
  });
});

describe("printenv", () => {
  test("writes the environment or single values", () => {
    expect(run("printenv").out).toBe(`${LOGIN}_=/usr/bin/printenv\n`);
    expect(run("printenv USER nope HOME")).toMatchObject({
      out: "alice\n/home/alice\n",
      err: "",
      status: 1,
    });
    expect(run("printenv -0 USER").out).toBe("alice\0");
    expect(run("printenv -x").status).toBe(2);
  });
});
