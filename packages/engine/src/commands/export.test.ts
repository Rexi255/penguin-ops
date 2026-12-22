import { describe, expect, test } from "vitest";

import { echo } from "./echo";
import { declare, exportCommand, typeset } from "./export";
import { printenv } from "./printenv";
import { set } from "./set";
import { testShell } from "./test-shell";
import { unset } from "./unset";

const run = testShell([exportCommand, declare, typeset, unset, set, printenv, echo]);

describe("export", () => {
  test("gives programs a variable of the shell", () => {
    expect(run("x=1; printenv x")).toMatchObject({ out: "", status: 1 });
    expect(run("x=1; export x; printenv x")).toMatchObject({ out: "1\n", status: 0 });
    expect(run("export x=1 y=2; printenv x y")).toMatchObject({ out: "1\n2\n", status: 0 });
    expect(run("export x; x=1; printenv x").out).toBe("1\n");
    expect(run("export x=1; export x+=2; printenv x").out).toBe("12\n");
    expect(run("x=1 printenv x; printenv x")).toMatchObject({ out: "1\n", status: 1 });
  });

  test("-n takes the attribute away and keeps the value", () => {
    expect(run("export x=1; export -n x; printenv x; echo $x")).toMatchObject({ out: "1\n" });
  });

  test("does not split or glob the value", () => {
    const quoted = 'a="1  2 *"; export b=$a; declare c=$a d+=$a; echo "$b|$c|$d"';
    expect(run(quoted).out).toBe("1  2 *|1  2 *|1  2 *\n");
    expect(run('a="1 2"; echo b=$a; export "b"=$a; echo $b')).toMatchObject({
      out: "b=1 2\n1\n",
      err: "bash: export: `2': not a valid identifier\n",
    });
  });

  test("lists the exported variables", () => {
    const list = run('export q="a\\"b\\$c"; export').out;
    expect(list).toBe(
      'declare -x HOME="/home/alice"\n' +
        'declare -x LOGNAME="alice"\n' +
        "declare -x OLDPWD\n" +
        'declare -x PATH="/usr/local/bin:/usr/bin:/bin:/usr/local/games:/usr/games"\n' +
        'declare -x PWD="/home/alice"\n' +
        'declare -x SHELL="/bin/bash"\n' +
        'declare -x TERM="xterm-256color"\n' +
        'declare -x USER="alice"\n' +
        'declare -x q="a\\"b\\$c"\n',
    );
    expect(run("export -p").out).toBe(run("declare -x").out);
  });

  test("an invalid name is an error, but the others count", () => {
    expect(run("export 1x=5 y=2 a-b; echo $? $y")).toMatchObject({
      out: "1 2\n",
      err:
        "bash: export: `1x=5': not a valid identifier\n" +
        "bash: export: `a-b': not a valid identifier\n",
    });
    expect(run("export -x")).toMatchObject({
      err:
        "bash: export: -x: invalid option\n" +
        "export: usage: export [-fn] [name[=value] ...] or export -p\n",
      status: 2,
    });
    expect(run("export -f x").notice).toEqual({ key: "option-not-simulated", option: "-f" });
  });
});

describe("declare", () => {
  test.each([
    ["declare x=1; declare -p x", 'declare -- x="1"\n'],
    ["declare -x x=1; declare -p x HOME", 'declare -x x="1"\ndeclare -x HOME="/home/alice"\n'],
    ["export x=1; declare +x x; declare -p x", 'declare -- x="1"\n'],
    ["export x; declare -p x", "declare -x x\n"],
    ["declare -p IFS", "declare -- IFS=$' \\t\\n'\n"],
    ["typeset x=1; echo $x", "1\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test("lists all variables", () => {
    expect(run("declare").out).toBe(run("set").out);
    expect(run("x=1; declare -p").out).toContain('declare -x USER="alice"\ndeclare -- x="1"\n');
  });

  test("errors", () => {
    expect(run("declare -p nope")).toMatchObject({
      err: "bash: declare: nope: not found\n",
      status: 1,
    });
    expect(run("typeset 1a=2")).toMatchObject({
      err: "bash: typeset: `1a=2': not a valid identifier\n",
      status: 1,
    });
    expect(run("declare -i x=1").notice).toEqual({ key: "option-not-simulated", option: "-i" });
    expect(run("declare +i x").notice).toEqual({ key: "option-not-simulated", option: "+i" });
  });
});

describe("unset", () => {
  test("removes variables and their export attribute", () => {
    expect(run("export x=1; unset x nope; x=2; printenv x; echo [$x]")).toMatchObject({
      out: "[2]\n",
      err: "",
    });
    expect(run("unset -v HOME; echo [$HOME]").out).toBe("[]\n");
  });

  test("errors", () => {
    expect(run("unset 1x")).toMatchObject({
      err: "bash: unset: `1x': not a valid identifier\n",
      status: 1,
    });
    expect(run("unset -fv x")).toMatchObject({
      err: "bash: unset: cannot simultaneously unset a function and a variable\n",
      status: 1,
    });
    expect(run("unset -n x").notice).toEqual({ key: "option-not-simulated", option: "-n" });
  });
});

describe("set", () => {
  test("lists the variables, quoted where it is needed", () => {
    const { out } = run("b=\"it's\"; a='x y'; c=; d='~a'; e=plain; f=a:~x; set");
    expect(out).toContain("IFS=$' \\t\\n'\n");
    expect(out).toMatch(/\na='x y'\nb='it'\\''s'\nc=\nd='~a'\ne=plain\nf=.*\n$/u);
  });

  test.each([
    ["set -e", { key: "option-not-simulated", option: "-e" }],
    ["set +x", { key: "option-not-simulated", option: "+x" }],
  ])("%s is not simulated", (input, notice) => {
    expect(run(input).notice).toEqual(notice);
  });
});
