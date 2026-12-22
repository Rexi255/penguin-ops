import { describe, expect, test } from "vitest";

import { systemRunner } from "../host-system-testing";
import { pgrep, pidof, pkill } from "./pgrep";
import { ps } from "./ps";

const run = systemRunner([pgrep, pkill, pidof, ps]);

describe("pgrep", () => {
  test.each([
    ["pgrep cron", "661\n"],
    ["pgrep ssh", "735\n1163\n"],
    ["pgrep -d, ssh", "735,1163\n"],
    ["pgrep -l ssh", "735 sshd\n1163 ssh-agent\n"],
    ["pgrep -a cron", "661 /usr/sbin/cron -f\n"],
    ["pgrep -a kswapd", "62 kswapd0\n"],
    ["pgrep -c ssh", "2\n"],
    ["pgrep -x ssh-agent", "1163\n"],
    ["pgrep -i XORG", "744\n"],
    ["pgrep -f 'cron -f'", "661\n"],
    ["pgrep 'cron|cupsd'", "661\n737\n"],
    ["pgrep -u alice -n", "1318\n"],
    ["pgrep -o ssh", "735\n"],
    ["pgrep -u 1000 ssh", "1163\n"],
    ["pgrep -U root,alice ssh", "735\n1163\n"],
    ["pgrep -G alice bash", "1318\n"],
    ["pgrep -P 731", "744\n1062\n"],
    ["pgrep -s 1318", "1318\n"],
    ["pgrep -g 1246", "1246\n"],
    ["pgrep -t pts/0", "1318\n"],
    ["pgrep -O 2300 bash", ""],
    ["pgrep -r Z", ""],
    ["pgrep -vc .", "0\n"],
  ])("%s", (input, stdout) => {
    const empty = stdout === "" || stdout === "0\n";
    expect(run(input)).toMatchObject({ stdout, stderr: "", status: empty ? 1 : 0 });
  });

  test.each([
    ["pgrep nope", 1, ""],
    [
      "pgrep systemd-timesyncd",
      1,
      "pgrep: pattern that searches for process name longer than 15 characters will result in zero matches\n" +
        "Try `pgrep -f' option to match against the complete command line.\n",
    ],
    [
      "pgrep",
      2,
      "pgrep: no matching criteria specified\nTry `pgrep --help' for more information.\n",
    ],
    [
      "pgrep a b",
      2,
      "pgrep: only one pattern can be provided\nTry `pgrep --help' for more information.\n",
    ],
    [
      "pgrep -no a",
      2,
      "pgrep: -n and -o are mutually exclusive\nTry `pgrep --help' for more information.\n",
    ],
    ["pgrep -u carol", 2, "pgrep: invalid user name: carol\n"],
    ["pgrep -G x", 2, "pgrep: invalid group name: x\n"],
    ["pgrep -P x", 2, "pgrep: invalid process id: x\n"],
    ["pgrep -O x a", 2, "pgrep: invalid argument: 'x'\n"],
  ])("@differential %s fails", (input, status, stderr) => {
    expect(run(input)).toMatchObject({ status, stderr, stdout: "" });
  });

  test("@differential an invalid pattern and an invalid option", () => {
    expect(run("pgrep '('")).toMatchObject({ status: 2 });
    expect(run("pgrep '('").stderr).toContain("pgrep: regex error: ");
    expect(run("pgrep -k").stderr).toMatch(/^pgrep: invalid option -- 'k'\n\nUsage:\n pgrep /u);
  });

  test("options that are not simulated and patterns that are too complex give a notice", () => {
    expect(run("pgrep -w a").notice).toBe("-w");
    expect(run("pgrep '(((a{99}){99}){99}){99}'").notice).toBe("complex-pattern-not-simulated");
  });
});

describe("pkill", () => {
  test("ends the matching processes", () => {
    const result = run("pkill firefox");
    expect(result).toMatchObject({ status: 0, stdout: "", stderr: "" });
    expect(run("pgrep firefox", { world: result.world }).status).toBe(1);
  });

  test("-e names them, -c counts them, and signals can be chosen", () => {
    expect(run("pkill -e xfdesktop").stdout).toBe("xfdesktop killed (pid 1220)\n");
    expect(run("pkill -c xfdesktop").stdout).toBe("1\n");
    expect(run("pkill -STOP firefox; ps -o stat= -C firefox-esr").stdout).toBe("Tl\n");
    expect(run("pkill --signal 19 firefox; ps -o stat= -C firefox-esr").stdout).toBe("Tl\n");
    expect(run("pkill -0 firefox; pgrep firefox").stdout).toBe("1246\n");
  });

  test("errors", () => {
    expect(run("pkill nope").status).toBe(1);
    expect(run("pkill cron")).toMatchObject({
      status: 1,
      stderr: "pkill: killing pid 661 failed: Operation not permitted\n",
    });
    expect(run("pkill --signal FOO cron")).toMatchObject({
      status: 2,
      stderr: 'pkill: Unknown signal "FOO".\n',
    });
    expect(run("pkill -k").stderr).toContain("Usage:\n pkill ");
  });

  test("ending the own session is not simulated", () => {
    expect(run("pkill -9 bash").notice).toBe("-KILL");
    expect(run("pkill bash")).toMatchObject({ status: 0, notice: undefined });
  });
});

describe("pidof", () => {
  test.each([
    ["pidof cron", "661\n", 0],
    ["pidof sshd bash", "735 1318\n", 0],
    ["pidof systemd", "1071 1\n", 0],
    ["pidof -s systemd", "1071\n", 0],
    ["pidof -o 1071 systemd", "1\n", 0],
    ["pidof -d , systemd", "1071,1\n", 0],
    ["pidof /usr/sbin/cron", "661\n", 0],
    ["pidof -q cron", "", 0],
    ["pidof nope kswapd0", "", 1],
    ["pidof", "", 1],
  ])("%s", (input, stdout, status) => {
    expect(run(input)).toMatchObject({ stdout, status });
  });

  test("@differential an invalid option", () => {
    expect(run("pidof -Q").stderr).toContain("invalid options on command line!");
  });
});
