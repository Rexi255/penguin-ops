import { describe, expect, test } from "vitest";

import { SYSTEM_TEST_NOW as NOW, systemRunner } from "../host-system-testing";
import { cat } from "./cat";
import { journalctl, matchesUnit, parseTimestamp } from "./journalctl";
import { kill } from "./kill";
import { systemctl } from "./systemctl";

const run = systemRunner([journalctl, systemctl, kill, cat]);
const lines = (input: string) => run(input, { user: "root" }).stdout.trimEnd().split("\n");
const HOUR = 3_600_000;

describe("journalctl", () => {
  test("root sees everything, oldest first", () => {
    const all = lines("journalctl --no-pager");
    expect(all[0]).toMatch(/^Jan 05 07:52:11 ws01 kernel: Linux version/u);
    expect(all.length).toBeGreaterThan(40);
    expect(lines("journalctl -r")).toEqual(all.toReversed());
    expect(lines("journalctl | cat")).toEqual(all);
    expect(lines("journalctl -b")).toEqual(all);
    expect(lines("journalctl -b 0")).toEqual(all);
    expect(lines("journalctl -n")).toEqual(all.slice(-10));
    expect(lines("journalctl -n 3")).toEqual(all.slice(-3));
    expect(lines("journalctl --lines=all")).toEqual(all);
    expect(lines("journalctl -e")).toEqual(all);
  });

  test("filters by unit, identifier and kernel", () => {
    expect(lines("journalctl -u cron").every((line) => /cron|CRON/iu.test(line))).toBe(true);
    expect(run("journalctl -un 20").stderr).toBe("Failed to add match '20': Invalid argument\n");
    expect(lines("journalctl -u 'ss*' -n1")).toEqual(lines("journalctl -u ssh -n1"));
    expect(lines("journalctl -t kernel")).toEqual(lines("journalctl -k"));
    expect(run("journalctl -n0", { user: "root" }).stdout).toBe("");
    expect(run("journalctl -qu nope", { user: "root" })).toMatchObject({ stdout: "", status: 0 });
  });

  test("filters by priority", () => {
    const warnings = lines("journalctl -p warning");
    expect(warnings).toContain(
      "Jan 05 07:52:13 ws01 kernel: ACPI: OSL: Resource conflict; ACPI support missing from driver?",
    );
    expect(lines("journalctl -p 4")).toEqual(warnings);
    expect(lines("journalctl -p warning..err")).toEqual(lines("journalctl -p err..warning"));
  });

  test("filters by time", () => {
    const all = lines("journalctl");
    expect(lines("journalctl --since today")).toEqual(all);
    expect(lines("journalctl -S '1 hour ago'")).toEqual(all);
    expect(lines("journalctl -S 08:00").every((line) => line.startsWith("Jan 05 08:"))).toBe(true);
    expect(lines("journalctl -U yesterday")).toEqual(["-- No entries --"]);
  });

  test.each([
    ["short-precise", /^Jan 05 07:52:11\.\d{6} ws01 kernel: /u],
    ["short-iso", /^2026-01-05T07:52:11\+00:00 ws01 kernel: /u],
    ["short-full", /^Mon 2026-01-05 07:52:11 UTC ws01 kernel: /u],
    ["cat", /^Linux version/u],
  ])("-o %s", (format, pattern) => {
    expect(lines(`journalctl -o ${format}`)[0]).toMatch(pattern);
  });

  test("--no-hostname", () => {
    expect(lines("journalctl --no-hostname")[0]).toMatch(/^Jan 05 07:52:11 kernel: /u);
  });

  test("other users see only their own messages and a hint", () => {
    const results = ["alice", "bob"].map((user) => run("journalctl -n 1", { user }));
    expect(results.filter(({ stderr }) => stderr.startsWith("Hint: You are"))).toHaveLength(1);
    expect(results.filter(({ stderr }) => stderr === "")).toHaveLength(1);
    expect(run("journalctl -q -n 1", { user: "alice" }).stderr).toBe("");
  });

  test("changes of services appear", () => {
    const { world } = run("systemctl restart cron; kill -9 735", { user: "root" });
    const show = (unit: string) => run(`journalctl -o cat -u ${unit}`, { user: "root", world });
    expect(show("cron").stdout).toContain("Stopped cron.service");
    expect(show("ssh").stdout).toContain("ssh.service: Main process exited, code=killed");
  });

  test.each([
    ["journalctl foo", "Failed to add match 'foo': Invalid argument"],
    ["journalctl -o foo", "Unknown output format 'foo'."],
    ["journalctl -nfoo", "Failed to parse lines 'foo'"],
    ["journalctl -p foo", "Unknown log level foo"],
    ["journalctl -S foo", "Failed to parse timestamp: foo"],
    ["journalctl -S today -U yesterday", "--since= must be before --until=."],
    ["journalctl -Q", "journalctl: invalid option -- 'Q'"],
  ])("@differential %s", (input, message) => {
    expect(run(input)).toMatchObject({ status: 1, stdout: "", stderr: `${message}\n` });
  });

  test.each([
    ["journalctl -f", "-f"],
    ["journalctl _PID=1", "_PID=1"],
    ["journalctl -b -1", "-b -1"],
    ["journalctl -o json", "-o json"],
    ["journalctl --vacuum-size=1G", "--vacuum-size"],
  ])("%s is not simulated", (input, option) => {
    expect(run(input).notice).toBe(option);
  });
});

describe("parseTimestamp", () => {
  const midnight = Date.UTC(2026, 0, 5);

  test.each([
    ["now", NOW],
    ["tomorrow", midnight + 24 * HOUR],
    ["-1h", NOW - HOUR],
    ["+1h30min", NOW + 1.5 * HOUR],
    ["2 days ago", NOW - 48 * HOUR],
    ["1w ago", NOW - 168 * HOUR],
    ["@1000", 1_000_000],
    ["2026-01-05", midnight],
    ["2026-01-04 23:00", midnight - HOUR],
    ["2026-01-05T01:00:01", midnight + HOUR + 1000],
    ["08:00", midnight + 8 * HOUR],
    ["", undefined],
    ["2026-02-30", undefined],
    ["25:00", undefined],
    ["-foo", undefined],
    ["3 parsecs ago", undefined],
    ["foo ago", undefined],
  ])("%s", (text, time) => {
    expect(parseTimestamp(text, NOW)).toBe(time);
  });
});

test.each([
  ["cron.service", "cron.service", true],
  ["cron.service", "c*n.serv?ce", true],
  ["cron.service", "*.service*", true],
  ["cron.service", "ssh*", false],
  ["cron.service", "*.timer", false],
])("%s matches %s: %s", (name, pattern, matches) => {
  expect(matchesUnit(name, pattern)).toBe(matches);
});
