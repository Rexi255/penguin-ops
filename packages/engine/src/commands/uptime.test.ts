import { describe, expect, test } from "vitest";

import {
  SYSTEM_TEST_NOW,
  SYSTEM_TEST_WORLD,
  systemRunner,
  withTestSystem,
} from "../host-system-testing";
import { uptime, w } from "./uptime";

const run = systemRunner([uptime, w]);
const HOUR = 3_600_000;
const stored = withTestSystem((system) => system, SYSTEM_TEST_WORLD);
const FIRST = " 08:31:00 up 38 min,  1 user,  load average: 0.08, 0.03, 0.01\n";

/** Runs `input` in a world that has been running since the test's morning. */
const later = (input: string, hours: number) =>
  run(input, { world: stored, now: SYSTEM_TEST_NOW + hours * HOUR }).stdout;

describe("uptime", () => {
  test("shows the time, the uptime, the users and the load", () => {
    expect(run("uptime")).toMatchObject({ status: 0, stdout: FIRST });
    expect(later("uptime", 2)).toContain(" up  2:38,  1 user, ");
    expect(later("uptime", 25)).toContain(" up 1 day,  1:38,  1 user, ");
    expect(later("uptime", 48)).toContain(" up 2 days, 38 min,  1 user, ");
  });

  test("-p and -s", () => {
    expect(run("uptime -p").stdout).toBe("up 38 minutes\n");
    expect(later("uptime -p", 24 * 8 + 1)).toBe("up 1 week, 1 day, 1 hour, 38 minutes\n");
    expect(run("uptime --since").stdout).toBe("2026-01-05 07:52:11\n");
  });

  test("@differential usage errors", () => {
    expect(run("uptime -x").stderr).toMatch(/^uptime: invalid option -- 'x'\n\nUsage:\n uptime /u);
    expect(run("uptime now")).toMatchObject({ status: 1 });
    expect(run("uptime -h").notice).toBe("-h");
  });
});

describe("w", () => {
  const HEADER = "USER     TTY      FROM              LOGIN@   IDLE   JCPU   PCPU  WHAT\n";

  test("@differential lists the logins", () => {
    expect(run("w").stdout).toBe(
      `${FIRST}${HEADER}alice    tty7     :0                07:57   33:58 21.70s  0.52s xfce4-session\n`,
    );
    expect(run("w alice").stdout).toBe(run("w").stdout);
    expect(run("w bob").stdout).toBe(FIRST + HEADER);
  });

  test("@differential short output, without header and without FROM", () => {
    expect(run("w -hs").stdout).toBe("alice    tty7     :0                33:58 xfce4-session\n");
    expect(run("w -hf").stdout).toBe(
      "alice    tty7      07:57   33:58 21.70s  0.52s xfce4-session\n",
    );
  });

  test("@differential older logins show the weekday or the date", () => {
    expect(later("w -h", 20)).toContain(" Mon07 ");
    expect(later("w -h", 20)).toContain("20:33m");
    expect(later("w -h", 24 * 9)).toContain("05Jan26");
    expect(later("w -h", 24 * 9)).toContain(" 9days");
  });

  test("a login whose process is gone shows nothing it does", () => {
    const gone = withTestSystem((system) => ({ ...system, processes: [] }));
    expect(run("w -hs", { world: gone }).stdout).toMatch(/ -\n$/u);
  });

  test("usage errors and notices", () => {
    expect(run("w -x").stderr).toContain("Usage:\n w [options] [user]");
    expect(run("w -p").notice).toBe("-p");
  });
});
