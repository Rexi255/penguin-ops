import { describe, expect, test } from "vitest";

import { echo } from "./echo";
import { letCommand } from "./let";
import { testShell } from "./test-shell";

const run = testShell([letCommand, echo]);

describe("let", () => {
  test.each([
    ["5*2", 10],
    ["2+3*4", 14],
    ["(2+3)*4", 20],
    ["-7/2", -3],
    ["-7%3", -1],
    ["2**10", 1024],
    ["2**3**2", 512],
    ["-2**2", 4],
    ["1<<3", 8],
    ["-16>>2", -4],
    ["7^2", 5],
    ["6&3|8", 10],
    ["!5", 0],
    ["!0 + ~5", -5],
    ["1<2", 1],
    ["3>=4||1", 1],
    ["1&&0", 0],
    ["3<=3", 1],
    ["3!=3", 0],
    ["3==3 && 4>3", 1],
    ["1?2:3", 2],
    ["0?2:0?3:4", 4],
    ["1,2", 2],
    ["0x1F", 31],
    ["010", 8],
    ["16#fF", 255],
    ["64#_", 63],
    ["2#101", 5],
    ["36#Z", 35],
    ["++5", 5],
    ["- -5", 5],
    ["9223372036854775807+1", "-9223372036854775808"],
    ["", 0],
    ["nope", 0],
  ])("x = %s", (expression, value) => {
    expect(run(`let 'x = (${expression === "" ? "0" : expression})'; echo $x`)).toMatchObject({
      out: `${String(value)}\n`,
      err: "",
    });
  });

  test.each([
    ["let a=5*2 b=a+1; echo $a $b", "10 11\n"],
    ["let 'a=2' 'b=a++ + ++a'; echo $a $b", "4 6\n"],
    ["let a=2 b=a--; let --a; echo $a $b", "0 2\n"],
    ["let a=7 'a+=5' 'a-=2' 'a*=3' 'a/=4' 'a%=5'; echo $a", "2\n"],
    ["let 'a=1' 'a<<=4' 'a>>=1' 'a|=3' 'a&=9' 'a^=1'; echo $a", "8\n"],
    ["x='1+1'; let z=x*2; echo $z", "4\n"],
    ["x=y; y=7; let z=x; echo $z", "7\n"],
    ["let '0 && (a=1)' '1 || (b=1)' '1 ? 0 : (c=1/0)'; echo [$a$b$c]", "[]\n"],
    ["let a=b=3; echo $a $b", "3 3\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "" });
  });

  test("the exit status tells whether the last value is 0", () => {
    expect(run("let 1 0").status).toBe(1);
    expect(run("let 0 -- 2").err).toContain("operand expected");
    expect(run("let -- 0 2").status).toBe(0);
    expect(run("let ''").status).toBe(1);
  });

  test.each([
    ["1/0", 'division by 0 (error token is "0")'],
    ["5 % 0 + 1", 'division by 0 (error token is "0 + 1")'],
    ["1+", 'syntax error: operand expected (error token is "+")'],
    ["x = ", 'syntax error: operand expected (error token is "= ")'],
    ["1 +* 2", 'syntax error: operand expected (error token is "* 2")'],
    ["@", 'syntax error: operand expected (error token is "@")'],
    ["5++", 'syntax error: operand expected (error token is "+")'],
    ["a b", 'syntax error in expression (error token is "b")'],
    ["1)", 'syntax error in expression (error token is ")")'],
    ["1.5", 'syntax error: invalid arithmetic operator (error token is ".5")'],
    ["2**-1", 'exponent less than 0 (error token is "1")'],
    ["08", 'value too great for base (error token is "08")'],
    ["3#5", 'value too great for base (error token is "3#5")'],
    ["99#5", 'invalid arithmetic base (error token is "99#5")'],
    ["2#", 'invalid integer constant (error token is "2#")'],
    ["1#", 'invalid arithmetic base (error token is "1#")'],
    ["10#5#", 'invalid number (error token is "10#5#")'],
    ["5=3", 'attempted assignment to non-variable (error token is "=3")'],
    ["(1", 'missing `)\' (error token is "1")'],
    ["1?2", '`:\' expected for conditional expression (error token is "2")'],
    ["1?:2", 'expression expected (error token is ":2")'],
    ["1?2:", 'expression expected (error token is ":")'],
  ])("%s is an error", (expression, message) => {
    expect(run(`let '${expression}'`)).toMatchObject({
      out: "",
      err: `bash: let: ${expression}: ${message}\n`,
      status: 1,
    });
  });

  test("recursion ends", () => {
    expect(run("x=x; let x")).toMatchObject({
      err: 'bash: let: x: expression recursion level exceeded (error token is "x")\n',
      status: 1,
    });
    expect(run(`let '${"(".repeat(5000)}'`).err).toContain("recursion level exceeded");
  });

  test("needs an expression, and arrays are not simulated", () => {
    expect(run("let")).toMatchObject({ err: "bash: let: expression expected\n", status: 1 });
    expect(run("let 'a[0]=1'").notice).toEqual({ key: "command-not-simulated" });
    expect(run("let --help").notice).toEqual({ key: "option-not-simulated", option: "--help" });
  });
});
