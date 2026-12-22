import { describe, expect, test } from "vitest";

import { numfmt } from "./numfmt";
import { printf } from "./printf";
import { testShell } from "./test-shell";

const run = testShell([numfmt, printf]);

describe("numfmt", () => {
  test.each([
    ["--to=si 1500 999 0 1000 999999 12345678", "1.5K 999 0 1.0K 1.0M 13M"],
    ["--to=si 9900 9950 1500.25 9999999999999999999999", "9.9K 10K 1.6K 10Z"],
    ["--to=si 0.5 0.04 9.96 99.5 -- -1500", "0 0 10 100 -1.5K"],
    ["--to=iec 1023.5 1025 10240 1048576 1000000000000", "1.0K 1.1K 10K 1.0M 932G"],
    ["--to=iec-i 2048 10", "2.0Ki 10"],
    ["--from=si 1K 1.5K 1M 1.2345K", "1000 1500 1000000 1235"],
    ["--from=iec 1K 2M", "1024 2097152"],
    ["--from=iec-i 1Ki", "1024"],
    ["--from=auto 1K 1Ki", "1000 1024"],
    ["--from=iec --to=si 1G", "1.1G"],
    ["1.5 1.50 007 .5", "1.5 1.50 7 0.5"],
    ["--grouping 1234567", "1234567"],
    ["--round=down --to=si 1999 -- -1999", "1.9K -2.0K"],
    ["--round=up --to=si 1901 -- -1999", "2.0K -1.9K"],
    ["--round=nearest --to=si 1449 1450", "1.4K 1.5K"],
    ["--round=towards-zero --to=si -- -1999", "-1.9K"],
    ["--to-unit=1000 2049 2049.5", "3 2.1"],
    ["--from-unit=512 4", "2048"],
    ["--from-unit=1Ki 2", "2048"],
    ["--from-unit=1K 2", "2000"],
    ["--suffix=B --to=si 1500 1500B", "1.5KB 1.5KB"],
    ["--suffix=B --from=si 1KB", "1000B"],
    ["--to=si --format=%.3f 5 1500", "5.000 1.500K"],
    ["--format=%.0f 1.5", "2"],
    ["--format=%05f -- -5", "-0005"],
    ["--to=si --format=a%08.1fb%% 1500", "a000001.5Kb%"],
    ["-d, --field=2 --to=si 1,2000,3", "1,2.0K,3"],
    ["-d, --field=2- --to=si 1,2000,3000", "1,2.0K,3.0K"],
    ["--invalid=ignore x 3", "x 3"],
  ])("numfmt %s", (args, out) => {
    expect(run(`numfmt ${args}`)).toMatchObject({
      out: `${out.replaceAll(" ", "\n")}\n`,
      err: "",
      status: 0,
    });
  });

  test.each([
    ["--padding=8 --to=si 1500", "    1.5K\n"],
    ["--padding=-8 --suffix=B 5", "5B      \n"],
    ["--format=%-6fx 5", "5     x\n"],
    ["--format=%6f 5", "     5\n"],
    ["--to=si ' 1500'", " 1.5K\n"],
    ["--field=-2 --to=si '1000 2000 3000'", "1.0K 2.0K 3000\n"],
    ["--field=2 --to=si 'c  2048  d'", "c  2.1K  d\n"],
    ["--field=2 --padding=5 'a 5 b'", "a     5 b\n"],
    ["--field=- --to=si '1000 2000'", "1.0K 2.0K\n"],
    ["--field=9 '1 2'", "1 2\n"],
    ["-z 1 2", "1\x002\0"],
    ["-d '' --to=si 1000", "1.0K\n"],
  ])("numfmt %s keeps blanks", (args, out) => {
    expect(run(`numfmt ${args}`)).toMatchObject({ out, err: "", status: 0 });
  });

  test("reads standard input", () => {
    expect(run("printf '1000 a\\n2000 b' | numfmt --to=si").out).toBe("1.0K a\n2.0K b");
    expect(run("printf 'size\\n2000\\n' | numfmt --header --to=si").out).toBe("size\n2.0K\n");
    expect(run("printf 'a\\nb\\n1000\\n' | numfmt --header=2 --to=si").out).toBe("a\nb\n1.0K\n");
    expect(run("numfmt --to=si").notice).toEqual({ key: "terminal-input-not-simulated" });
    expect(run("numfmt < /home").err).toBe("numfmt: error reading input: Is a directory\n");
  });

  test.each([
    ["abc", "invalid number: ‘abc’"],
    ["''", "invalid number: ‘’"],
    ["1.", "invalid number: ‘1.’"],
    ["1K", "rejecting suffix in input: ‘1K’ (consider using --from)"],
    ["1X", "invalid suffix in input: ‘1X’"],
    ["--from=si 1Ki", "invalid suffix in input ‘1Ki’: ‘i’"],
    ["--from=iec-i 1K", "missing 'i' suffix in input: ‘1K’ (e.g Ki/Mi/Gi)"],
    ["12345678901234567890", "value too large to be printed: '1.23457e+19' (consider using --to)"],
    [
      "1000000000000000000000000000000000000",
      "value too large to be converted: ‘1000000000000000000000000000000000000’",
    ],
    ["--from=si 1000000Q", "value too large to be printed: '1e+36' (cannot handle values > 999Q)"],
  ])("numfmt %s cannot be converted", (args, message) => {
    expect(run(`numfmt ${args}`)).toMatchObject({
      out: "",
      err: `numfmt: ${message}\n`,
      status: 2,
    });
  });

  test("--invalid decides how errors go on", () => {
    expect(run("numfmt 5 x 6")).toMatchObject({ out: "5\n", status: 2 });
    expect(run("numfmt --invalid=fail x 3")).toMatchObject({ out: "x\n3\n", status: 2 });
    expect(run("numfmt --invalid=warn x 3")).toMatchObject({
      out: "x\n3\n",
      err: "numfmt: invalid number: ‘x’\n",
      status: 0,
    });
  });

  const TRY = "\nTry 'numfmt --help' for more information.";
  test.each([
    ["--padding=0 1", "invalid padding value ‘0’"],
    ["--header=0 1", "invalid header value ‘0’"],
    ["--from-unit=x 1", "invalid unit size: ‘x’"],
    ["-d ab 1", "the delimiter must be a single character"],
    ["--grouping --to=si 1", "grouping cannot be combined with --to"],
    ["--grouping --format=%f 1", "--grouping cannot be combined with --format"],
    ["--format=%d 1", "invalid format ‘%d’, directive must be %[0]['][-][N][.][N]f"],
    ["--format=x 1", "format ‘x’ has no % directive"],
    ["--format=%f%f 1", "format ‘%f%f’ has too many % directives"],
    ["--format=%10 1", "format ‘%10’ ends in %"],
    ["--field 1 --field 2 1", "multiple field specifications"],
    ["--field=0 1", `fields are numbered from 1${TRY}`],
    ["--field=x 1", `invalid field value ‘x’${TRY}`],
    ["--field=3-2 1", `invalid decreasing range${TRY}`],
    ["--field=1,- 1", `invalid range with no endpoint: -${TRY}`],
    [
      "--to=auto 1",
      `invalid argument ‘auto’ for ‘--to’\nValid arguments are:\n  - ‘none’\n  - ‘si’\n  - ‘iec’\n  - ‘iec-i’${TRY}`,
    ],
    [
      "--from=foo 1",
      `invalid argument ‘foo’ for ‘--from’\nValid arguments are:\n  - ‘none’\n  - ‘auto’\n  - ‘si’\n  - ‘iec’\n  - ‘iec-i’${TRY}`,
    ],
    [
      "--round=x 1",
      `invalid argument ‘x’ for ‘--round’\nValid arguments are:\n  - ‘up’\n  - ‘down’\n  - ‘from-zero’\n  - ‘towards-zero’\n  - ‘nearest’${TRY}`,
    ],
    [
      "--invalid=x 1",
      `invalid argument ‘x’ for ‘--invalid’\nValid arguments are:\n  - ‘abort’\n  - ‘fail’\n  - ‘warn’\n  - ‘ignore’${TRY}`,
    ],
  ])("numfmt %s is a usage error", (args, message) => {
    expect(run(`numfmt ${args}`)).toMatchObject({
      out: "",
      err: `numfmt: ${message}\n`,
      status: 1,
    });
  });
});
