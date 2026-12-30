import { describe, expect, test } from "vitest";

import { echo } from "./echo";
import { declare, exportCommand, typeset } from "./export";
import { printenv } from "./printenv";
import { set } from "./set";
import { testShell } from "./test-shell";
import { replay } from "./transcript-testing";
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

// Bash's messages and exit statuses, measured in bash 5.3 and checked against the source of 5.2.37.
describe("readonly", () => {
  test("protects a variable from every kind of change", () => {
    const transcript = `
$ readonly x=5 e; x=6; echo same line
bash: x: readonly variable
[1]
$ echo $? $x; x+=1
1 5
bash: x: readonly variable
[1]
$ y=2 x=6 z=3
bash: x: readonly variable
[1]
$ echo "$y [$z]"; x=7 y=8 env | grep '^[xy]='
2 []
bash: x: readonly variable
y=8
$ for x in a b; do echo $x; done
bash: x: readonly variable
[1]
$ echo $((x=3)); echo same line
bash: x: readonly variable
[1]
$ ((x++)); echo $?; for ((x=1; x<3; x++)); do echo no; done
bash: x: readonly variable
1
bash: x: readonly variable
[1]
$ echo \${e:=3}; echo same line
bash: e: readonly variable
[2]
$ let a=2 x=3 b=4; echo $? $a [$b]; let '0 && (x=1)'
bash: x: readonly variable
1 2 []
[1]
$ read a x b <<< '1 2 3'; echo $? $a [$b]; read -N 2 x <<< foo
bash: x: readonly variable
1 1 []
bash: x: readonly variable
[1]
$ printf -v x hi; echo $?; unset x; echo $?; unset e
bash: x: readonly variable
1
bash: unset: x: cannot unset: readonly variable
1
bash: unset: e: cannot unset: readonly variable
[1]
$ readonly x=7; export x=8; declare x=9; declare +r x; declare +rx x
bash: x: readonly variable
bash: x: readonly variable
bash: declare: x: readonly variable
bash: declare: x: readonly variable
bash: declare: x: readonly variable
[1]
$ declare -p x; bash -c 'x=2; echo $x'; echo $x
declare -rx x="5"
2
5
$ readonly PWD; cd /; pwd; echo $PWD
bash: PWD: readonly variable
/
/home/alice
`;
    expect(replay(transcript, {})).toBe(transcript);
  });

  test("lists the readonly variables", () => {
    const transcript = `
$ readonly; readonly b=1 a; declare -rx c=2; readonly
declare -r a
declare -r b="1"
declare -rx c="2"
$ readonly -p; declare -r; declare +x c; declare -p c
declare -r a
declare -r b="1"
declare -rx c="2"
declare -r a
declare -r b="1"
declare -rx c="2"
declare -r c="2"
$ readonly 1x d=1 -q; echo $? $d; readonly -q
bash: readonly: \`1x': not a valid identifier
bash: readonly: \`-q': not a valid identifier
1 1
bash: readonly: -q: invalid option
readonly: usage: readonly [-aAf] [name[=value] ...] or readonly -p
[2]
$ readonly -f f
<option-not-simulated -f>
[1]
`;
    expect(replay(transcript, {})).toBe(transcript);
  });

  test("in functions: a local copy is allowed only of a caller's local variable", () => {
    const transcript = `
$ readonly x=5; f() { local x=3; echo $? $x; local x; declare x=1; }; f
bash: local: x: readonly variable
1 5
bash: local: x: readonly variable
bash: declare: x: readonly variable
[1]
$ f() { local -r y=1; local y=2; g; echo $y; }; g() { local y=3; echo $y; }; f; y=4; echo $y
bash: local: y: readonly variable
3
1
4
$ f() { readonly z=1; }; f; z=2
bash: z: readonly variable
[1]
$ f() { local a=1; readonly a; a=2; echo no; }; f; echo same line
bash: a: readonly variable
[1]
$ a=3; echo $a
3
$ f() { local -x d=4; local c; local -r; local -p c nope; }; f
declare -- c
declare -x d="4"
declare -- c
bash: local: nope: not found
[1]
`;
    expect(replay(transcript, {})).toBe(transcript);
  });

  test("sh writes dash's message", () => {
    const transcript = `
$ sh -c 'readonly x=1; x=2'
sh: 1: x: is read only
[1]
`;
    expect(replay(transcript, {})).toBe(transcript);
  });
});
