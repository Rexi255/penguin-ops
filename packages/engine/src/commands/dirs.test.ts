import { describe, expect, test } from "vitest";

import { dirs, popd, pushd } from "./dirs";
import { cd } from "./cd";
import { pwd } from "./pwd";
import { testShell } from "./test-shell";

const run = testShell([dirs, pushd, popd, cd, pwd], {
  "/usr/bin/": {},
  "/etc/": {},
  "/home/alice/docs/": {},
});

/** Fills the stack with /etc, /usr and / without output. */
const FILL = "cd /; pushd /usr > /tmp/x; pushd /etc > /tmp/x; ";
const at = testShell([dirs, pushd, popd, cd, pwd], {
  "/usr/": {},
  "/etc/": {},
  "/tmp/": { mode: 0o1777 },
});

describe("pushd, popd and dirs", () => {
  test.each([
    ["dirs", "~\n"],
    ["dirs -l", "/home/alice\n"],
    ["pushd /usr; pushd /etc; pwd", "/usr ~\n/etc /usr ~\n/etc\n"],
    ["pushd docs; popd; pwd", "~/docs ~\n~\n/home/alice\n"],
    ["pushd /usr; pushd; pushd", "/usr ~\n~ /usr\n/usr ~\n"],
    ["pushd /usr; cd bin; dirs", "/usr ~\n/usr/bin ~\n"],
    ["pushd -n /tmp; pwd", "~ /tmp\n/home/alice\n"],
    ["pushd /usr; pushd -", "/usr ~\n~ /usr ~\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test.each([
    ["dirs -v", " 0  /etc\n 1  /usr\n 2  /\n"],
    ["dirs -p", "/etc\n/usr\n/\n"],
    ["dirs +0; dirs -0; dirs -v +1", "/etc\n/\n 1  /usr\n"],
    ["pushd +1; pwd", "/usr / /etc\n/usr\n"],
    ["pushd -0", "/ /etc /usr\n"],
    ["popd +1; pwd", "/etc /\n/etc\n"],
    ["popd -0", "/etc /usr\n"],
    ["popd -n", "/etc /\n"],
    ["popd; popd; pwd", "/usr /\n/\n/\n"],
    ["dirs -c; dirs --", "/etc\n"],
  ])("with three directories, %s", (input, out) => {
    expect(at(FILL + input)).toMatchObject({ out, err: "", status: 0 });
  });

  test.each([
    ["pushd", "bash: pushd: no other directory\n", 1],
    ["popd", "bash: popd: directory stack empty\n", 1],
    ["pushd /nope", "bash: pushd: /nope: No such file or directory\n", 1],
    ["pushd a b", "bash: pushd: too many arguments\n", 1],
    ["pushd +7", "bash: pushd: directory stack empty\n", 1],
    ["pushd -", "bash: pushd: OLDPWD not set\n", 1],
    ["pushd / > x; popd +7", "bash: popd: 7: directory stack index out of range\n", 1],
    ["popd x", "bash: popd: x: invalid argument\npopd: usage: popd [-n] [+N | -N]\n", 2],
    ["pushd -x", "bash: pushd: -x: invalid number\npushd: usage: pushd [-n] [+N | -N | dir]\n", 2],
    ["dirs x", "bash: dirs: x: invalid option\ndirs: usage: dirs [-clpv] [+N] [-N]\n", 2],
  ])("@differential %s fails", (input, err, status) => {
    expect(run(input)).toMatchObject({ out: "", err, status });
  });

  test("a failed pushd keeps the stack", () => {
    expect(run("pushd /nope; dirs").out).toBe("~\n");
    expect(run("dirs --help").notice).toEqual({ key: "option-not-simulated", option: "--help" });
  });
});
