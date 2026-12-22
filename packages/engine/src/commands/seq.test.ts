import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { seq } from "./seq";
import { testShell } from "./test-shell";

const run = testShell([seq, cat]);

describe("seq", () => {
  test.each([
    ["3", "1 2 3"],
    ["2 4", "2 3 4"],
    ["1 2 6", "1 3 5"],
    ["3 -1 1", "3 2 1"],
    ["-3 -1", "-3 -2 -1"],
    ["-- -1 1", "-1 0 1"],
    ["1e3 1001", "1000 1001"],
    ["0x10 0x11", "16 17"],
    ["0x1.8 3", "1.5 2.5"],
    ["0 0.1 0.3", "0.0 0.1 0.2 0.3"],
    ["1.10 .05 1.25", "1.10 1.15 1.20 1.25"],
    ["1 2.0", "1 2"],
    ["1.0 2", "1.0 2.0"],
    ["1e-1 0.3", "0.1"],
    ["99999999999999999999 100000000000000000000", "99999999999999999999 100000000000000000000"],
    ["-w 8 11", "08 09 10 11"],
    ["-w -2 2", "-2 -1 00 01 02"],
    ["-w 001 3", "001 002 003"],
    ["-w +1 1", "1"],
    [
      "-w 1 0.5 10.5 | cat",
      "01.0 01.5 02.0 02.5 03.0 03.5 04.0 04.5 05.0 05.5 06.0 06.5 07.0 07.5 08.0 08.5 09.0 09.5 10.0 10.5",
    ],
    ["-w .5 2", "0.5 1.5"],
    ["-f %05.1f 1 2", "001.0 002.0"],
    ["-f 'x%%%g%%' 1 2", "x%1% x%2%"],
    ["-f %g 1 1000000 2000001", "1 1e+06 2e+06"],
    ["-f %5Lg -1 0", "   -1     0"],
  ])("seq %s", (args, out) => {
    const result = run(`seq ${args}`);
    expect(result).toMatchObject({ err: "", status: 0 });
    expect(result.out).toBe(`${out.replace(/(?<=\S) /gu, "\n")}\n`);
  });

  test("a separator, and sequences without a number", () => {
    expect(run("seq -s, 3").out).toBe("1,2,3\n");
    expect(run("seq --separator=': ' 2").out).toBe("1: 2\n");
    expect(run("seq -s -1 2").out).toBe("1-12\n");
    expect(run("seq 5 1")).toMatchObject({ out: "", err: "", status: 0 });
    expect(run("seq -5")).toMatchObject({ out: "", err: "", status: 0 });
    expect(run("seq 1 -inf")).toMatchObject({ out: "", status: 0 });
  });

  test.each([
    ["", "missing operand"],
    ["1 2 3 4", "extra operand ‘4’"],
    ["x", "invalid floating point argument: ‘x’"],
    ["1x", "invalid floating point argument: ‘1x’"],
    ["1 0 3", "invalid Zero increment value: ‘0’"],
    ["nan", "invalid ‘not-a-number’ argument: ‘nan’"],
    ["-w -f %g 1", "format string may not be specified when printing equal width strings"],
    ["-x", "invalid option -- 'x'"],
  ])("seq %s is a usage error", (args, message) => {
    expect(run(`seq ${args}`)).toMatchObject({
      out: "",
      err: `seq: ${message}\nTry 'seq --help' for more information.\n`,
      status: 1,
    });
  });

  test.each([
    ["%d", "has unknown %d directive"],
    ["x", "has no % directive"],
    ["%%", "has no % directive"],
    ["%g%g", "has too many % directives"],
    ["%5", "ends in %"],
  ])("the format %s", (format, message) => {
    expect(run(`seq -f '${format}' 1`)).toMatchObject({
      err: `seq: format ‘${format}’ ${message}\n`,
      status: 1,
    });
  });

  test("what is too much or not simulated", () => {
    expect(run("seq 1 inf").notice).toEqual({ key: "large-output-not-simulated" });
    expect(run("seq 1000000000").notice).toEqual({ key: "large-output-not-simulated" });
    expect(run("seq inf 1").notice).toEqual({ key: "command-not-simulated" });
    expect(run("seq -f %a 1").notice).toEqual({ key: "option-not-simulated", option: "%a" });
  });
});
