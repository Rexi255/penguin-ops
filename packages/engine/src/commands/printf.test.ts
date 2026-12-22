import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { echo } from "./echo";
import { printf } from "./printf";
import { testShell } from "./test-shell";

const run = testShell([printf, echo, cat]);

describe("printf", () => {
  test.each([
    ["'%s-%s\\n' a b c", "a-b\nc-\n"],
    ["'%s\\n'", "\n"],
    ["'%d %s|'", "0 |"],
    ["hello extra", "hello"],
    ["-- '-%s\\n' a", "-a\n"],
    ["'%5s|%-5s|%05d|%+d|% d|' a b 5 6 7", "    a|b    |00005|+6| 7|"],
    ["'%x|%X|%o|%#x|%#X|%#o|%u|' 255 255 8 255 255 8 9", "ff|FF|10|0xff|0XFF|010|9|"],
    ["'%#08x|%8x|%-8x|%#6x|' 255 255 255 255", "0x0000ff|      ff|ff      |  0xff|"],
    [
      "'%.2s|%.3d|%*d|%-*d|%.*f|%*d|' abc 5 6 7 6 7 2 3.14159 -3 1",
      "ab|005|     7|7     |3.14|1  |",
    ],
    ["'%.0d|%.*d|' 0 -1 0", "|0|"],
    ["'%-010d|%+5d|%+.3d|%x' 5 5 5 -1", "5         |   +5|+005|ffffffffffffffff"],
    ["'%d ' 0x1f 010 \"'a\" ' 5' +7 '' -0x10", "31 8 97 5 7 0 -16 "],
    ["'%i %ld %hhd %u' 1 2 3 -1", "1 2 3 18446744073709551615"],
    ["'%c%c|%3c|%-3c|' abc d x y", "ad|  x|y  |"],
    ["'%q %q %Q|%.2Q' 'a b' '' \"it's\" 'a b'", "a\\ b '' it\\'s|a\\ "],
    ["'%b' 'a\\tb\\cde' x", "a\tb"],
    ["'%b|%6b|' '\\0101 \\101 \\x41 \\u263a' 'a\\tb'", "A A A ☺|   a\tb|"],
    ["'%b' 'a\\qb\\'", "a\\qb\\"],
    ["'\\x41\\101\\0101\\u00e4\\e[0m\\q\\\"'", 'AA\b1ä\x1b[0m\\q"'],
    ["'100%% \\\\'", "100% \\"],
    ["'%e %g %G %E' 12345.678 0.00001 1e20 0", "1.234568e+04 1e-05 1E+20 0.000000E+00"],
    ["'%g %g %g %g %#.3g' 100000 1000000 0.0001 0.1 1", "100000 1e+06 0.0001 0.1 1.00"],
    ["'%.0f %.0f %.0f' 0.5 1.5 2.5", "0 2 2"],
    ["'%.20f %.2f %.2f' 0.1 1.005 2.675", "0.10000000000000000000 1.00 2.67"],
    [
      "'%5.1f|%-10.3e|%08.2f|%+g|%8f' 2.25 1234.5 -3.14159 5 inf",
      "  2.2|1.234e+03 |-0003.14|+5|     inf",
    ],
    ["'%f %f %f %F' 0x10 -inf \"'a\" nan", "16.000000 -inf 97.000000 NAN"],
    ["'%.3f %.1f %.0e' 9.9996 0.05 9.5", "10.000 0.1 1e+01"],
    ["'%f' 0x1.8p1", "3.000000"],
    ["'%g %f' 1e-5000 1e5000", "0 inf"],
    ["'%(%F %T)T|%()T|%12(%Y)T' 0 0 0", "1970-01-01 00:00:00|00:00:00|        1970"],
    ["'%(%F)T %(%H)T' -1", "2026-12-22 10"],
  ])("printf %s", (args, out) => {
    expect(run(`printf ${args}`)).toMatchObject({ out, err: "", status: 0 });
  });

  test("widths count bytes", () => {
    expect(run("printf '%4s|%.2s|' ä ä").out).toBe("  ä|ä|");
    expect(run("printf '%.1s' ä").notice).toEqual({ key: "invalid-utf8-not-simulated" });
    expect(run("printf '%c' ä").notice).toEqual({ key: "invalid-utf8-not-simulated" });
    expect(run("printf '\\ud800'").notice).toEqual({ key: "invalid-utf8-not-simulated" });
  });

  test("-v sets a variable", () => {
    expect(run("printf -v x '%03d\\n' 7; echo \"[$x]\"").out).toBe("[007\n]\n");
  });

  test.each([
    ["'%d\\n' abc", "0\n", "abc: invalid number"],
    ["'%d\\n' 12abc", "12\n", "12abc: invalid number"],
    ["'%d' 08", "0", "08: invalid octal number"],
    ["'%d' 0xg", "0", "0xg: invalid hex number"],
    ["'%i' 3.7", "3", "3.7: invalid number"],
    ["'%.1f' 1.5x", "1.5", "1.5x: invalid number"],
    ["'%s %d\\n' a 1 b x", "a 1\nb 0\n", "x: invalid number"],
    [
      "'%d' 99999999999999999999",
      "9223372036854775807",
      "warning: 99999999999999999999: Numerical result out of range",
    ],
    [
      "'%d' -99999999999999999999",
      "-9223372036854775808",
      "warning: -99999999999999999999: Numerical result out of range",
    ],
    ["'a%'", "a", "`%': missing format character"],
    ["'%5.2z'", "", "`%5.2z': missing format character"],
    ["'a%y' 1", "a", "`y': invalid format character"],
    ["'%5%'", "", "`%': invalid format character"],
  ])("printf %s is an error", (args, out, message) => {
    expect(run(`printf ${args}`)).toMatchObject({
      out,
      err: `bash: printf: ${message}\n`,
      status: 1,
    });
  });

  test("missing digits after an escape", () => {
    expect(run("printf 'a\\x'")).toMatchObject({
      out: "a\\x",
      err: "bash: printf: missing hex digit for \\x\n",
    });
    expect(run("printf '\\u'").err).toBe("bash: printf: missing unicode digit for \\u\n");
    expect(run("printf '%(%F'")).toMatchObject({ status: 1 });
  });

  test("usage errors", () => {
    const usage = "printf: usage: printf [-v var] format [arguments]\n";
    expect(run("printf")).toMatchObject({ err: usage, status: 2 });
    expect(run("printf -z")).toMatchObject({
      err: `bash: printf: -z: invalid option\n${usage}`,
      status: 2,
    });
    expect(run("printf -v 1x a")).toMatchObject({
      err: "bash: printf: `1x': not a valid identifier\n",
      status: 2,
    });
  });

  test.each([
    ["printf %a 1", "%a"],
    ["printf %n x", "%n"],
    ["printf -v 'x[1]' a", "-v"],
    ["printf '%(%F)T' -2", "%(...)T"],
  ])("%s is not simulated", (input, option) => {
    expect(run(input).notice).toEqual({ key: "option-not-simulated", option });
  });

  test("a huge width is large output", () => {
    expect(run("printf '%9999999s%9999999s%9999999s' a b c").notice).toEqual({
      key: "large-output-not-simulated",
    });
  });
});
