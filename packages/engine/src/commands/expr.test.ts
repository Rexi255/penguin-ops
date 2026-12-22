import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { expr } from "./expr";
import { testShell } from "./test-shell";

const run = testShell([expr, cat]);

describe("expr", () => {
  test.each([
    ["1 + 2", "3"],
    ["2 + 3 \\* 4", "14"],
    ["\\( 1 + 2 \\) \\* 3", "9"],
    ["10 / 4 \\* 4", "8"],
    ["-5 % 3", "-2"],
    ["-7 / 2", "-3"],
    ["-- 5 - 3", "2"],
    ["99999999999999999999 + 1", "100000000000000000000"],
    ["1 \\< 2", "1"],
    ["b \\> a", "1"],
    ["1 == 1", "1"],
    ["2 != 1", "1"],
    ["2 \\>= 2", "1"],
    ["2 \\<= 2", "1"],
    ["0 \\| 5", "5"],
    ["1 \\| 1 / 0", "1"],
    ["a \\& b", "a"],
    ["length häuser", "6"],
    ["index hello lo", "3"],
    ["substr hello 2 3", "ell"],
    ["match abc ab", "2"],
    ["+ length", "length"],
    ["abc : a", "1"],
    ["abc : 'a.*'", "3"],
    ["abc : 'a\\(.\\)'", "b"],
    ["foo.tar.gz : '\\(.*\\)\\.'", "foo.tar"],
    ["/usr/bin/ls : '.*/\\(.*\\)'", "ls"],
    ["aXb1 : '\\([a-z]\\)X\\([a-z]\\)'", "a"],
    ["--foo", "--foo"],
  ])("expr %s", (expression, value) => {
    expect(run(`expr ${expression}`)).toMatchObject({ out: `${value}\n`, err: "", status: 0 });
  });

  test.each([
    ["0", "0"],
    ["00", "00"],
    ["''", ""],
    ["1 = 1.0", "0"],
    ["10 \\< 9", "0"],
    ["1 \\& 0", "0"],
    ["0 \\& 1 / 0", "0"],
    ["'' \\| ''", "0"],
    ["abc : x", "0"],
    ["abc : 'x\\(.\\)'", ""],
    ["substr hello 0 3", ""],
    ["substr hello x 3", ""],
    ["index abc z", "0"],
  ])("expr %s is null, so its status is 1", (expression, value) => {
    expect(run(`expr ${expression}`)).toMatchObject({ out: `${value}\n`, err: "", status: 1 });
  });

  test.each([
    ["", "missing operand\nTry 'expr --help' for more information."],
    ["1 +", "syntax error: missing argument after ‘+’"],
    ["1 2", "syntax error: unexpected argument ‘2’"],
    ["\\( 1 + 2", "syntax error: expecting ')' after ‘2’"],
    ["\\( 1 2 \\)", "syntax error: expecting ')' instead of ‘2’"],
    ["\\( \\)", "syntax error: unexpected ')'"],
    ["length", "syntax error: missing argument after ‘length’"],
    ["1 / 0", "division by zero"],
    ["1 % 0", "division by zero"],
    ["a + 1", "non-integer argument"],
    ["1.5 \\* 2", "non-integer argument"],
    ["abc : '\\(a'", "Unmatched ( or \\("],
  ])("expr %s is an error", (expression, message) => {
    expect(run(`expr ${expression}`)).toMatchObject({
      out: "",
      err: `expr: ${message}\n`,
      status: 2,
    });
  });

  test("what the game does not simulate", () => {
    expect(run("expr --help").notice).toEqual({ key: "option-not-simulated", option: "--help" });
    const complex = { key: "complex-pattern-not-simulated" };
    expect(run("expr aab : '\\(a\\)*b'").notice).toEqual(complex);
    expect(run("expr aab : '\\(a\\)\\1b'").notice).toEqual(complex);
    expect(run("expr aab : 'x\\|\\(a\\)'").notice).toEqual(complex);
  });

  test("its output goes through a pipe", () => {
    expect(run("expr 1 + 1 | cat").out).toBe("2\n");
  });
});
