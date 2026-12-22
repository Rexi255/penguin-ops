import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { date } from "./date";
import { exportCommand } from "./export";
import { testShell } from "./test-shell";

// The game time is Tuesday, 2026-12-22 10:30:00 UTC.
const run = testShell([date, cat, exportCommand], {
  "/home/alice/note": { content: "", mtime: Date.UTC(2026, 0, 5, 9, 30, 5) },
  "/closed/": { mode: 0o700 },
});

const MONDAY = "@1767605405";

describe("date", () => {
  test("@differential writes the game time", () => {
    expect(run("date")).toMatchObject({ out: "Tue Dec 22 10:30:00 UTC 2026\n", status: 0 });
    expect(run("date -u").out).toBe("Tue Dec 22 10:30:00 UTC 2026\n");
    expect(run("date -r note").out).toBe("Mon Jan  5 09:30:05 UTC 2026\n");
    expect(run("date +%F | cat").out).toBe("2026-12-22\n");
  });

  test.each([
    ["%a|%A|%b|%B|%h", "Mon|Monday|Jan|January|Jan"],
    ["%c|%C|%d|%D|%e|%F", "Mon Jan  5 09:30:05 2026|20|05|01/05/26| 5|2026-01-05"],
    ["%g|%G|%V|%u|%w|%U|%W|%j|%q", "26|2026|02|1|1|01|01|005|1"],
    ["%H|%I|%k|%l|%M|%S|%N|%p|%P", "09|09| 9| 9|30|05|000000000|AM|am"],
    [
      "%r|%R|%T|%s|%x|%X|%y|%Y|%m",
      "09:30:05 AM|09:30|09:30:05|1767605405|01/05/26|09:30:05|26|2026|01",
    ],
    ["%z|%:z|%::z|%:::z|%Z|%%", "+0000|+00:00|+00:00:00|+00|UTC|%"],
    ["%-d|%_d|%05d|%_5m|%-j|%10Y", "5| 5|00005|    1|5|0000002026"],
    ["%^a|%#Z|%#p|%^B|%10b|%010B", "MON|utc|am|JANUARY|       Jan|000January"],
    ["%3N|%-N|%Ey|%Od", "000|0|26|05"],
    ["%Q|%", "%Q|%"],
    ["a%nb%tc", "a\nb\tc"],
    ["", ""],
  ])("+%s", (format, out) => {
    expect(run(`date -d ${MONDAY} '+${format}'`)).toMatchObject({ out: `${out}\n`, err: "" });
  });

  test.each([
    ["-R", "Mon, 05 Jan 2026 09:30:05 +0000"],
    ["-I", "2026-01-05"],
    ["-Iseconds", "2026-01-05T09:30:05+00:00"],
    ["--iso-8601=h", "2026-01-05T09+00:00"],
    ["-Im", "2026-01-05T09:30+00:00"],
    ["-Ins", "2026-01-05T09:30:05,000000000+00:00"],
    ["--rfc-3339=seconds", "2026-01-05 09:30:05+00:00"],
    ["--rfc-3339=date", "2026-01-05"],
  ])("%s", (option, out) => {
    expect(run(`date -d ${MONDAY} ${option}`)).toMatchObject({ out: `${out}\n`, err: "" });
  });

  test.each([
    ["yesterday", "2026-12-21 10:30:00"],
    ["tomorrow", "2026-12-23 10:30:00"],
    ["now", "2026-12-22 10:30:00"],
    ["", "2026-12-22 00:00:00"],
    ["+2 days", "2026-12-24 10:30:00"],
    ["-1 day", "2026-12-21 10:30:00"],
    ["2 weeks ago", "2026-12-08 10:30:00"],
    ["fortnight ago", "2026-12-08 10:30:00"],
    ["1 month", "2027-01-22 10:30:00"],
    ["last year", "2025-12-22 10:30:00"],
    ["next week", "2026-12-29 10:30:00"],
    ["third day", "2026-12-25 10:30:00"],
    ["90 minutes", "2026-12-22 12:00:00"],
    ["1 hour ago", "2026-12-22 09:30:00"],
    ["30 sec", "2026-12-22 10:30:30"],
    ["10 days ago 5 hours", "2026-12-12 15:30:00"],
    ["3 days ago 12:00", "2026-12-19 12:00:00"],
    ["tomorrow 08:00", "2026-12-23 08:00:00"],
    ["12:00 +1 hour", "2026-12-22 12:00:00"],
    ["monday", "2026-12-28 00:00:00"],
    ["next monday", "2026-12-28 00:00:00"],
    ["tues", "2026-12-22 00:00:00"],
    ["next tuesday", "2026-12-29 00:00:00"],
    ["last friday", "2026-12-18 00:00:00"],
    ["this friday", "2026-12-25 00:00:00"],
    ["friday 14:00", "2026-12-25 14:00:00"],
    ["2026-01-05 10:00", "2026-01-05 10:00:00"],
    ["2026-01-05T10:00:00Z", "2026-01-05 10:00:00"],
    ["2026-01-05T10:00:00+02:00", "2026-01-05 08:00:00"],
    ["2026-01-05 10:00 CET", "2026-01-05 09:00:00"],
    ["2026-01-05 10:00 UTC+1", "2026-01-05 09:00:00"],
    ["2026-01-05 10:00:30.5", "2026-01-05 10:00:30"],
    ["2026-01-05 2 days", "2026-01-07 00:00:00"],
    ["2026-01-31 +1 month", "2026-03-03 00:00:00"],
    ["2026/01/05", "2026-01-05 00:00:00"],
    ["01/05/2026", "2026-01-05 00:00:00"],
    ["12/25", "2026-12-25 00:00:00"],
    ["26-1-5", "2026-01-05 00:00:00"],
    ["20260105", "2026-01-05 00:00:00"],
    ["20260105 1015", "2026-01-05 10:15:00"],
    ["Jan 5 2026", "2026-01-05 00:00:00"],
    ["Jan 5, 2026 3:04pm", "2026-01-05 15:04:00"],
    ["5 Jan", "2026-01-05 00:00:00"],
    ["5 Jan 10:15", "2026-01-05 10:15:00"],
    ["22-Dec-2026", "2026-12-22 00:00:00"],
    ["Tue, 22 Dec 2026 10:30:00 +0000", "2026-12-22 10:30:00"],
    ["Tue Dec 22 10:30:00 UTC 2026", "2026-12-22 10:30:00"],
    ["10am", "2026-12-22 10:00:00"],
    ["12am", "2026-12-22 00:00:00"],
    ["12 p.m.", "2026-12-22 12:00:00"],
    ["1230", "2026-12-22 12:30:00"],
    ["EST", "2026-12-22 05:00:00"],
    ["@1700000000", "2023-11-14 22:13:20"],
    ["@-1", "1969-12-31 23:59:59"],
  ])("-d %j", (text, out) => {
    expect(run(`date -d '${text}' '+%F %T'`)).toMatchObject({ out: `${out}\n`, err: "" });
  });

  test.each([
    "foo",
    "2026-13-01",
    "2026-02-30",
    "25:00",
    "13pm",
    "10:30:61",
    "10:30 11:30",
    "2026-01-05 2026-01-06",
    "monday friday",
    "january",
    "24.12.2026",
    "1 day ago ago",
    "next",
    "utc cet",
    "1700000000",
    "@99999999999999999999",
  ])("-d %j is not a date", (text) => {
    expect(run(`date -d '${text}'`)).toMatchObject({
      out: "",
      err: `date: invalid date ‘${text}’\n`,
      status: 1,
    });
  });

  test.each([
    ["date -r nope", "nope: No such file or directory"],
    ["date -r /closed/x", "/closed/x: Permission denied"],
    ["date foo", "invalid date ‘foo’"],
    ["date -R -I", "multiple output formats specified"],
    ["date -R +%F", "multiple output formats specified"],
    [
      "date -d now -r note",
      "the options to specify dates for printing are mutually exclusive\n" +
        "Try 'date --help' for more information.",
    ],
    ["date +%F x", "extra operand ‘x’\nTry 'date --help' for more information."],
    [
      "date -d now x",
      "the argument ‘x’ lacks a leading '+';\n" +
        "when using an option to specify date(s), any non-option\n" +
        "argument must be a format string beginning with '+'\n" +
        "Try 'date --help' for more information.",
    ],
    [
      "date --rfc-3339=x",
      "invalid argument ‘x’ for ‘--rfc-3339’\nValid arguments are:\n" +
        "  - ‘date’\n  - ‘seconds’\n  - ‘ns’\nTry 'date --help' for more information.",
    ],
    ["date -x", "invalid option -- 'x'\nTry 'date --help' for more information."],
  ])("%s fails", (input, message) => {
    expect(run(input)).toMatchObject({ out: "", err: `date: ${message}\n`, status: 1 });
  });

  test("the clock cannot be set, and only UTC is simulated", () => {
    expect(run("date -s now").notice).toEqual({ key: "option-not-simulated", option: "-s" });
    expect(run("date 122210302026").notice).toEqual({ key: "command-not-simulated" });
    expect(run("TZ=Europe/Berlin date").notice).toEqual({
      key: "variable-not-simulated",
      variable: "TZ",
    });
    expect(run("TZ=Europe/Berlin date -u +%H").out).toBe("10\n");
    expect(run("TZ=UTC date +%H").out).toBe("10\n");
  });
});
