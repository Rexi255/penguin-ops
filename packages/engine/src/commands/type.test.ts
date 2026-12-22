import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { cd } from "./cd";
import { command } from "./command";
import { echo } from "./echo";
import { pwd } from "./pwd";
import { testShell } from "./test-shell";
import { type } from "./type";
import { which } from "./which";

const run = testShell([type, command, which, cat, cd, echo, pwd], {
  "/usr/local/bin/backup": { content: "", mode: 0o755 },
  "/usr/local/bin/notes": "",
  "/home/alice/tool": { content: "", mode: 0o755 },
});

describe("type", () => {
  test.each([
    ["type cd cat if", "cd is a shell builtin\ncat is /usr/bin/cat\nif is a shell keyword\n"],
    ["type -t cd cat if", "builtin\nfile\nkeyword\n"],
    ["type -a echo", "echo is a shell builtin\necho is /usr/bin/echo\necho is /bin/echo\n"],
    ["type -P echo", "/usr/bin/echo\n"],
    ["type -p echo cat", "/usr/bin/cat\n"],
    ["type -ap echo", "/usr/bin/echo\n/bin/echo\n"],
    ["type backup ./tool", "backup is /usr/local/bin/backup\n./tool is ./tool\n"],
    ["type /bin/cat mount", "/bin/cat is /bin/cat\nmount is /usr/bin/mount\n"],
    ["type", ""],
    ["PATH=/home/alice; type tool", "tool is /home/alice/tool\n"],
    ["PATH=:/usr; type tool", "tool is ./tool\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test.each([
    ["type nope cd", "cd is a shell builtin\n", "bash: type: nope: not found\n"],
    ["type notes", "", "bash: type: notes: not found\n"],
    ["type useradd", "", "bash: type: useradd: not found\n"],
    ["type -t nope", "", ""],
    ["type -P cd", "", ""],
    ["type ''", "", "bash: type: : not found\n"],
  ])("%s fails", (input, out, err) => {
    expect(run(input)).toMatchObject({ out, err, status: 1 });
  });

  test("root finds the programs of /usr/sbin", () => {
    const { out } = run("type useradd", { user: "root" });
    expect(out).toBe("useradd is /usr/sbin/useradd\n");
  });
});

describe("command", () => {
  test.each([
    ["command", ""],
    ["command -v cd cat if", "cd\n/usr/bin/cat\nif\n"],
    ["command -V cd cat", "cd is a shell builtin\ncat is /usr/bin/cat\n"],
    ["command echo a b", "a b\n"],
    ["command -p echo a", "a\n"],
    ["command cd /usr; pwd", "/usr\n"],
    ["echo a | command cat", "a\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test.each([
    ["command -v nope", 1, ""],
    ["command -V nope", 1, "bash: command: nope: not found\n"],
    ["command nope", 127, "bash: nope: command not found\n"],
    ["command cat /nope", 1, "cat: /nope: No such file or directory\n"],
    [
      "command -x",
      2,
      "bash: command: -x: invalid option\n" + "command: usage: command [-pVv] command [arg ...]\n",
    ],
  ])("%s fails with %i", (input, status, err) => {
    expect(run(input)).toMatchObject({ out: "", err, status });
  });

  test("passes on what the game does not simulate", () => {
    expect(run("command mount").notice).toEqual({ key: "command-not-simulated" });
  });
});

describe("which", () => {
  test.each([
    ["which cat echo", "/usr/bin/cat\n/usr/bin/echo\n", 0],
    ["which -a cat", "/usr/bin/cat\n/bin/cat\n", 0],
    ["which -s cat", "", 0],
    ["which cd", "", 1],
    ["which nope cat", "/usr/bin/cat\n", 1],
    ["which", "", 1],
  ])("%s", (input, out, status) => {
    expect(run(input)).toMatchObject({ out, err: "", status });
  });

  test("@differential an unknown option is an error", () => {
    expect(run("which -x cat")).toMatchObject({
      err: "Illegal option -x\nUsage: /usr/bin/which [-as] args\n",
      status: 2,
    });
    expect(run("which --help").status).toBe(2);
  });
});
