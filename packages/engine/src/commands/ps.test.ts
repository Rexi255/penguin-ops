import { describe, expect, test } from "vitest";

import {
  SYSTEM_TEST_NOW,
  SYSTEM_TEST_WORLD,
  systemRunner,
  withTestSystem,
} from "../host-system-testing";
import { cat } from "./cat";
import { ps } from "./ps";

const run = systemRunner([ps, cat]);

const DAY = 86_400_000;

/** The lines of the output that contain `text`. */
function linesWith(input: string, text: string, columns = 200): readonly string[] {
  return run(input, { columns })
    .stdout.split("\n")
    .filter((line) => line.includes(text));
}

describe("ps formats", () => {
  test("ps shows the processes of the own terminal", () => {
    expect(run("ps")).toMatchObject({
      status: 0,
      stdout:
        "    PID TTY          TIME CMD\n" +
        "   1318 pts/0    00:00:00 bash\n" +
        "   4129 pts/0    00:00:00 ps\n",
    });
  });

  test.each([
    [
      "ps -ef",
      "UID          PID    PPID  C STIME TTY          TIME CMD",
      "root         661       1  0 07:52 ?        00:00:00 /usr/sbin/cron -f",
    ],
    [
      "ps aux",
      "USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND",
      "root         661  0.0  0.0   6696  2944 ?        Ss   07:52   0:00 /usr/sbin/cron -f",
    ],
    ["ps -e", "    PID TTY          TIME CMD", "    661 ?        00:00:00 cron"],
    [
      "ps ax",
      "    PID TTY      STAT   TIME COMMAND",
      "    661 ?        Ss     0:00 /usr/sbin/cron -f",
    ],
    [
      "ps -ej",
      "    PID    PGID     SID TTY          TIME CMD",
      "    661     661     661 ?        00:00:00 cron",
    ],
    [
      "ps axj",
      "   PPID     PID    PGID     SID TTY        TPGID STAT   UID   TIME COMMAND",
      "      1     661     661     661 ?             -1 Ss       0   0:00 /usr/sbin/cron -f",
    ],
    [
      "ps -efj",
      "UID          PID    PPID    PGID     SID  C STIME TTY          TIME CMD",
      "root         661       1     661     661  0 07:52 ?        00:00:00 /usr/sbin/cron -f",
    ],
  ])("%s", (input, header, row) => {
    const lines = run(input).stdout.split("\n");
    expect(lines[0]).toBe(header);
    expect(lines).toContain(row);
  });

  test("ps -aux means ps aux", () => {
    expect(linesWith("ps -aux", "cron -f")).toEqual(linesWith("ps aux", "cron -f"));
  });

  test("a value that is too wide moves the columns after it until free space follows", () => {
    expect(linesWith("ps aux", "firefox")).toEqual([
      "alice       1246  2.3  5.1 3143808 412672 ?      Sl   07:57   0:48 /usr/lib/firefox-esr/firefox-esr",
    ]);
  });

  test("lines end at the terminal's width unless w or a pipe says otherwise", () => {
    const longest = (input: string) =>
      Math.max(
        ...run(input, { columns: 80 })
          .stdout.split("\n")
          .map((line) => line.length),
      );
    expect(longest("ps aux")).toBe(80);
    expect(longest("ps auxw")).toBe(132);
    expect(longest("ps auxww")).toBeGreaterThan(132);
    expect(longest("ps aux | cat")).toBeGreaterThan(132);
    expect(longest("ps aux --width 60")).toBe(60);
    expect(longest("ps aux --cols=60")).toBe(60);
  });

  test("the forest draws the children below their parents", () => {
    expect(linesWith("ps axf", "_ ").slice(-4)).toEqual(
      [
        "   1309 ?        Sl     0:01          \\_ /usr/bin/xfce4-terminal",
        "   1318 pts/0    Ss     0:00              \\_ bash",
        "   4129 pts/0    R+     0:00                  \\_ ps axf",
        "   1073 ?        S      0:00  \\_ (sd-pam)",
      ]
        .concat(
          "   1082 ?        Ss     0:00  \\_ /usr/bin/dbus-daemon --session --address=systemd: --nofork --nopidfile --systemd-activation --syslog-only",
        )
        .slice(-4),
    );
    expect(linesWith("ps -eH", "bash")).toEqual(["   1318 pts/0    00:00:00         bash"]);
    expect(linesWith("ps -e --forest", "xfwm4")[0]).toMatch(/ {6}\\_ xfwm4$/u);
  });

  test("@differential start times of other days and years are dates", () => {
    const now = SYSTEM_TEST_NOW;
    const old = withTestSystem((system) => ({
      ...system,
      processes: system.processes.map((process) =>
        process.pid === 1246
          ? { ...process, startTime: now - 3 * DAY, nice: 5, cpuTime: 2 * DAY + 3_723_000 }
          : process,
      ),
    }));
    const show = (columns: string) => run(`ps -o ${columns} -p 1246`, { world: old }).stdout;
    expect(show("stime=")).toBe("Jan02\n");
    expect(show("bsdstart=")).toBe(" Jan02\n");
    expect(show("start=")).toBe("  Jan 02\n");
    expect(show("etime=")).toBe(" 3-00:00:00\n");
    expect(show("time=")).toBe("2-01:02:03\n");
    expect(show("stat=")).toBe("SNl\n");
    const lastYear = withTestSystem(
      (system) => ({
        ...system,
        processes: system.processes.map((process) => ({ ...process, startTime: now - 30 * DAY })),
      }),
      SYSTEM_TEST_WORLD,
    );
    expect(run("ps -o stime= -p 1246", { world: lastYear }).stdout).toBe("2025\n");
  });
});

describe("ps -o and --sort", () => {
  test("columns with their own headers", () => {
    expect(run("ps -o pid,user=WHO -o comm -p 661").stdout).toBe(
      "    PID WHO      COMMAND\n    661 root     cron\n",
    );
    expect(run("ps -o pid= -o args= -p 661").stdout).toBe("    661 /usr/sbin/cron -f\n");
    expect(run("ps --no-headers --format pid,ppid,ni,pri,nlwp -p 661").stdout).toBe(
      "    661       1   0  19    1\n",
    );
    expect(run("ps ho pid p 661").stdout).toBe("    661\n");
  });

  test("dates, times and other values", () => {
    const names = ["lstart", "start", "etimes", "s", "uid", "group", "unit", "bsdstart", "etime"];
    const columns = names.map((name) => `-o ${name}=`).join(" ");
    expect(run(`ps ${columns} -p 661`).stdout.trim().split(/ +/u).join(" ")).toBe(
      "Mon Jan 5 07:52:14 2026 07:52:14 2326 S 0 root cron.service 07:52 38:46",
    );
  });

  test("sorting by one or several keys", () => {
    const pids = (input: string) =>
      run(input)
        .stdout.split("\n")
        .slice(0, 3)
        .map((line) => line.trim());
    expect(pids("ps -eo pid= --sort=-rss")).toEqual(["1246", "744", "1187"]);
    expect(pids("ps -eo pid= --sort -%mem")).toEqual(["1246", "744", "1187"]);
    expect(pids("ps -eo pid= --sort=user,-pid")).toEqual(["4129", "1318", "1309"]);
    expect(pids("ps axo pid= k -pcpu")).toEqual(["1246", "744", "1187"]);
  });
});

describe("ps selections", () => {
  const pids = (input: string) => run(`${input} -o pid=`).stdout.trim().split(/\s+/u);

  test.each([
    ["ps -p 1,661", ["1", "661"]],
    ["ps 1 661", ["1", "661"]],
    ["ps -q 661", ["661"]],
    ["ps --pid 661 --pid 1", ["1", "661"]],
    ["ps --ppid 731", ["744", "1062"]],
    ["ps -C cron,cupsd", ["661", "737"]],
    ["ps -t pts/0", ["1318", "4129"]],
    ["ps -t 1", ["733"]],
    ["ps t tty7", ["744"]],
    ["ps -s 1318", ["1318", "4129"]],
    ["ps -g 1318", ["1318", "4129"]],
    ["ps --sid 661", ["661"]],
    ["ps -a", ["4129"]],
    ["ps r", ["4129"]],
  ])("%s", (input, expected) => {
    expect(pids(input)).toEqual(expected);
  });

  test("users and groups", () => {
    expect(pids("ps -u alice")).toEqual(pids("ps -U 1000"));
    expect(pids("ps -G alice")).toEqual(pids("ps U alice"));
    expect(pids("ps -u alice")).toContain("1246");
    expect(pids("ps -d")).not.toContain("661");
    expect(pids("ps -N -u root")).toEqual(pids("ps -u alice"));
    expect(pids("ps x")).toEqual(pids("ps -u alice"));
    expect(pids("ps a")).toEqual(["733", "744", "1318", "4129"]);
  });

  test("nothing found is exit status 1 with only the header", () => {
    expect(run("ps -p 9999")).toMatchObject({
      status: 1,
      stdout: "    PID TTY          TIME CMD\n",
    });
  });

  test("root sees only its own ps on the user's terminal", () => {
    expect(run("ps -o comm=", { user: "root" }).stdout).toBe("ps\n");
  });
});

describe("ps errors", () => {
  test.each([
    ["ps -u carol", "user name does not exist"],
    ["ps -G nope", "group name does not exist"],
    ["ps -p abc", "process ID list syntax error"],
    ["ps -p", "list of process IDs must follow -p"],
    ["ps -p ,", "improper list"],
    ["ps -o foo", 'unknown user-defined format specifier "foo"'],
    ["ps --sort=foo", "unknown sort specifier"],
    ["ps -Q", "unsupported SysV option"],
    ["ps q", "unsupported option (BSD syntax)"],
    ["ps --foo", "unknown gnu long option"],
    ["ps --width x", "number of columns must follow --width, --width, or --columns"],
  ])("@differential %s", (input, message) => {
    const result = run(input);
    expect(result).toMatchObject({ status: 1, stdout: "" });
    expect(result.stderr).toMatch(/^error: [^\n]+\n\nUsage:\n ps \[options\]\n/u);
    expect(result.stderr).toContain(`error: ${message}\n`);
  });

  test.each([
    ["ps -eL", "-L"],
    ["ps -el", "-l"],
    ["ps auxe", "e"],
    ["ps --help", "--help"],
  ])("%s gives a notice", (input, option) => {
    expect(run(input).notice).toBe(option);
  });
});
