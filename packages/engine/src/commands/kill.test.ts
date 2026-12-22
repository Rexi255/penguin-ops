import { describe, expect, test } from "vitest";

import { systemRunner } from "../host-system-testing";
import { kill } from "./kill";
import { ps } from "./ps";

const run = systemRunner([kill, ps]);

const USAGE =
  "kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n";

describe("kill", () => {
  test.each([
    "kill 1246",
    "kill -9 1246",
    "kill -KILL 1246",
    "kill -SIGKILL 1246",
    "kill -s KILL 1246",
    "kill -s 9 1246",
    "kill -sKILL 1246",
    "kill -n 9 1246",
    "kill -n9 1246",
    "kill -TERM -- 1246",
    "kill -- -1246",
    "kill 99999 1246",
  ])("%s ends the process", (input) => {
    const result = run(input);
    expect(result.status).toBe(0);
    expect(run("ps -p 1246", { world: result.world }).status).toBe(1);
  });

  test("signal 0 only checks", () => {
    const result = run("kill -0 1246; kill -EXIT 1246; kill -0 0");
    expect(result).toMatchObject({ status: 0, stderr: "", stdout: "" });
    expect(run("ps -p 1246", { world: result.world }).status).toBe(0);
  });

  test("STOP and CONT show up in the state of ps", () => {
    expect(run("kill -STOP 1246; ps -o stat= -p 1246").stdout).toBe("Tl\n");
    expect(run("kill -STOP 1246; kill -CONT 1246; ps -o stat= -p 1246").stdout).toBe("Sl\n");
  });

  test.each([
    ["kill 1", "(1) - Operation not permitted"],
    ["kill 661", "(661) - Operation not permitted"],
    ["kill -- -661", "(-661) - Operation not permitted"],
    ["kill 99999", "(99999) - No such process"],
    ["kill -- -99999", "(-99999) - No such process"],
    ["kill abc", "abc: arguments must be process or job IDs"],
    ["kill %1", "%1: no such job"],
    ["kill ''", "`': not a pid or valid job spec"],
    ["kill -FOO 1246", "FOO: invalid signal specification"],
    ["kill -99 1246", "99: invalid signal specification"],
    ["kill -s FOO 1246", "FOO: invalid signal specification"],
    ["kill -s", "-s: option requires an argument"],
    ["kill -l FOO", "FOO: invalid signal specification"],
  ])("%s fails", (input, message) => {
    expect(run(input)).toMatchObject({ status: 1, stderr: `bash: kill: ${message}\n` });
  });

  test.each(["kill", "kill -9", "kill -?"])("%s writes the usage", (input) => {
    expect(run(input)).toMatchObject({ status: 2, stderr: USAGE });
  });

  test("root may end the processes of others", () => {
    const result = run("kill 661", { user: "root" });
    expect(run("ps -C cron", { world: result.world }).status).toBe(1);
  });

  test("the shell ignores TERM; ending the session is not simulated", () => {
    expect(run("kill 1318")).toMatchObject({ status: 0, notice: undefined });
    expect(run("kill -9 1318").notice).toBe("-KILL");
    expect(run("kill 1309").notice).toBe("-TERM");
    expect(run("kill -9 -1").notice).toBe("-KILL");
    expect(run("kill -- -1318 -1309").notice).toBe("-TERM");
    expect(run("kill --help").notice).toBe("--help");
  });

  test("changes before the notice stay", () => {
    const result = run("kill -9 1246 1318");
    expect(run("ps -p 1246", { world: result.world }).status).toBe(1);
  });

  test("-l lists the signals", () => {
    const { stdout } = run("kill -l");
    expect(stdout.split("\n")[0]).toBe(
      " 1) SIGHUP\t 2) SIGINT\t 3) SIGQUIT\t 4) SIGILL\t 5) SIGTRAP",
    );
    expect(stdout.split("\n").at(-2)).toBe("63) SIGRTMAX-1\t64) SIGRTMAX");
    expect(run("kill -L").stdout).toBe(stdout);
  });

  test("-l translates numbers, names and exit statuses", () => {
    expect(run("kill -l 9 KILL sigterm 137 0").stdout).toBe("KILL\n9\n15\nKILL\nEXIT\n");
  });
});
