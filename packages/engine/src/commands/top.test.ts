import { describe, expect, test } from "vitest";

import { systemRunner } from "../host-system-testing";
import { top } from "./top";

const run = systemRunner([top]);

/** The PIDs in the order shown. */
const pids = (input: string) =>
  run(input)
    .stdout.split("\n")
    .slice(7)
    .flatMap((line) => line.trim().split(/\s+/u).slice(0, 1))
    .filter((pid) => pid !== "");

describe("top -bn1", () => {
  test("@differential the summary and the busiest process", () => {
    const lines = run("top -bn1").stdout.split("\n");
    expect(lines.slice(0, 8)).toEqual([
      "top - 08:31:00 up 38 min,  1 user,  load average: 0.08, 0.03, 0.01",
      "Tasks:  47 total,   1 running,  46 sleeping,   0 stopped,   0 zombie",
      "%Cpu(s):  1.2 us,  0.6 sy,  0.0 ni, 98.1 id,  0.1 wa,  0.0 hi,  0.0 si,  0.0 st ",
      "MiB Mem :   7763.0 total,   4621.0 free,   1704.0 used,   1694.8 buff/cache     ",
      "MiB Swap:   8096.0 total,   8096.0 free,      0.0 used.   6059.0 avail Mem ",
      "",
      "    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND",
      "   1246 alice     20   0 3143808 412672 297120 S   2.4   5.2   0:48.30 firefox-esr",
    ]);
  });

  test("selecting and sorting", () => {
    expect(pids("top -b -n 1 -p 661 -p 1,735")).toEqual(["1", "735", "661"]);
    expect(pids("top -bn1 -u alice")).not.toContain("1");
    expect(pids("top -bn1 -u 1000")).toEqual(pids("top -bn1 -u alice"));
    expect(pids("top -bn1 -o PID")[0]).toBe("4129");
    expect(pids("top -bn1 -o -PID")[0]).toBe("1");
    expect(pids("top -bn1 -o %MEM").slice(0, 2)).toEqual(["1246", "744"]);
  });

  test.each(["PR", "NI", "VIRT", "RES", "TIME+", "COMMAND"])(
    "-o %s sorts in both directions",
    (field) => {
      const down = pids(`top -bn1 -o ${field}`);
      expect(down.length).toBeGreaterThan(20);
      expect(pids(`top -bn1 -o +${field}`)).toEqual(down);
      expect(pids(`top -bn1 -o -${field}`).toSorted()).toEqual(down.toSorted());
    },
  );

  test("-c shows the command lines", () => {
    expect(run("top -cbn1 -p 661").stdout).toMatch(/ \/usr\/sbin\/cron -f\n$/u);
  });

  test("without -b or -n 1 it cannot run", () => {
    expect(run("top").notice).toBe("endless-command-not-simulated");
    expect(run("top -b").notice).toBe("endless-command-not-simulated");
    expect(run("top -bn2").notice).toBe("-n 2");
    expect(run("top -H").notice).toBe("-H");
  });

  test.each([
    ["top -bn x", "bad iterations argument 'x'"],
    ["top -bn1 -u carol", "Invalid user"],
    ["top -bn1 -p x", "bad pid 'x'"],
    ["top -bn1 -o FOO", "unrecognized field name 'FOO'"],
    ["top foo", "unknown option 'foo'"],
  ])("@differential %s", (input, message) => {
    expect(run(input)).toMatchObject({ status: 1, stderr: `top: ${message}\n` });
  });
});
