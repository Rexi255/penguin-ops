import { describe, expect, test } from "vitest";

import { bc } from "./bc";
import { cat } from "./cat";
import { echo } from "./echo";
import { printf } from "./printf";
import { testShell } from "./test-shell";

const PROGRAM = `/* the factorial
   of a number */
define f(n) {
  auto m
  if (n <= 1) return (1)
  m = n - 1
  return (n * f(m))
}
f(20)
`;

const run = testShell([bc, cat, echo, printf], {
  "/home/alice/fact.bc": PROGRAM,
  "/home/alice/quit.bc": "1\nquit\n2\n",
  "/home/alice/bad.bc": "1 +\n",
});

/** Runs `program` with `bc OPTIONS`. */
const calculate = (program: string, options = "") => run(`echo '${program}' | bc ${options}`);

describe("bc", () => {
  test.each([
    ["1+1", "2"],
    ["2+3*4-1", "13"],
    ["(2+3)*4", "20"],
    ["2^10; 2^3^2; -2^2", "1024 512 4"],
    ["10/3; 10%3; -7/2; -7%2", "3 1 -3 -1"],
    ["scale=2; 10/3; 1/3; -1/3; 0/3", "3.33 .33 -.33 0"],
    ["scale=5; 7%3; 7.5%2", ".00001 0"],
    ["1.50*2.25; 1.5+2.25; 0.1*0.1", "3.37 3.75 0"],
    ["scale=3; 2^-2; 1.5^3; 2^0", ".250 3.375 1"],
    ["sqrt(2); scale=10; sqrt(2); sqrt(16); sqrt(0)", "1 1.4142135623 4.0000000000 0"],
    ["length(123.45); length(.05); length(0); scale(1.500)", "5 2 1 3"],
    ["a=5; b=a*2; b; a; (a=7)", "10 5 7"],
    ["a=5; a+=2; a; a-=1; a*=3; a; a/=2; a; a%=5; a; a^=2; a", "7 18 9 4 16"],
    ["a=1; a++; a; ++a; a--; --a", "1 2 3 3 1"],
    ["x[1]=4; x[2]=x[1]+1; x[2]; x[3]; x[1]++; x[1]", "5 0 4 5"],
    ["5; last+1; .*2", "5 6 12"],
    ["3>2; 3<2; 1==1; 1!=1; 2>=2; 3<=2; !0; !5", "1 0 1 0 1 0 1 0"],
    ["1&&0; 1&&2; 0||3; 0||0; 1||1/0", "0 1 1 0 1"],
    ["ibase=16; FF; A; ibase=A; 10", "255 10 10"],
    ["ibase=2; 1010; .1", "10 .5"],
    ["obase=16; 255; 10.5; -31", "FF A.8 -1F"],
    ["obase=2; 10; 0; .5", "1010 0 .1000"],
    ["obase=2; ibase=16; 1F", "11111"],
    ["for (i=1; i<=3; i++) i", "1 2 3"],
    ["for (;;) { i=i+1; if (i==2) continue; if (i>4) break; i }", "1 3 4"],
    ["i=3; while (i) { i; i=i-1 }", "3 2 1"],
    ["if (1>2) 1 else 2", "2"],
    ["if (0) 1", ""],
    ["define d(x) { return x*2 }; d(4); d(d(1))", "8 4"],
    ["define g() { return; }; g()", "0"],
    ["define h(a[]) { a[0]=9; return a[1]; }; b[0]=1; b[1]=2; h(b[]); b[0]", "2 1"],
    ["define void v(x) { x }; v(3)", "3"],
    ["define k(x) { auto y[]; y[0]=x; while (1) { return y[0] } }; y[0]=1; k(5); y[0]", "5 1"],
    ["1 # a comment", "1"],
    ["1; halt; 2", "1"],
  ])("%s", (program, out) => {
    expect(calculate(program)).toMatchObject({
      out: out === "" ? "" : `${out.replaceAll(" ", "\n")}\n`,
      err: "",
      status: 0,
    });
  });

  test("texts and print", () => {
    expect(calculate('"a b"; 1').out).toBe("a b1\n");
    expect(calculate('print "x=", 1+1, "\\t\\q\\n"').out).toBe('x=2\t"\n');
  });

  test("obase above 16 writes digits as numbers", () => {
    expect(calculate("obase=60; 3661; .5").out).toBe(" 01 01 01\n.30\n");
  });

  test("long numbers break the line after 68 digits", () => {
    const [first = "", second = ""] = calculate("2^300").out.split("\n");
    expect(first).toHaveLength(69);
    expect(first.endsWith("\\")).toBe(true);
    expect(first.slice(0, -1) + second).toBe(String(2n ** 300n));
  });

  test("@differential the mathematics library", () => {
    const cases = [
      ["scale", "20"],
      ["4*a(1)", "3.14159265358979323844"],
      ["a(-2)", "-1.10714871779409050301"],
      ["e(1)", "2.71828182845904523536"],
      ["e(-1)", ".36787944117144232159"],
      ["e(10)", "22026.46579480671651695790"],
      ["l(2)", ".69314718055994530941"],
      ["l(.5)", "-.69314718055994530941"],
      ["l(1)", "0"],
      ["l(0)", "-99999999999999999999.00000000000000000000"],
      ["s(1)", ".84147098480789650665"],
      ["c(0)", "1.00000000000000000000"],
      ["c(100)", ".86231887228768393410"],
      ["j(0,1)", ".76519768655796655144"],
      ["j(-1,1)", "-.44005058574493351595"],
      ["10/3", "3.33333333333333333333"],
    ] as const;
    const result = calculate(cases.map(([program]) => program).join("; "), "-l");
    expect(result.err).toBe("");
    expect(result.out.split("\n")).toEqual([...cases.map(([, out]) => out), ""]);
  });

  test("files run before standard input", () => {
    expect(run("echo 'f(3)' | bc -q fact.bc").out).toBe("2432902008176640000\n6\n");
    expect(run("bc quit.bc").out).toBe("1\n");
    expect(run("bc < fact.bc").out).toBe("2432902008176640000\n");
    expect(run("bc fact.bc")).toMatchObject({
      out: "2432902008176640000\n",
      notice: { key: "terminal-input-not-simulated" },
    });
    expect(run("bc nope.bc")).toMatchObject({ err: "File nope.bc is unavailable.\n", status: 1 });
  });

  test.each([
    ["echo '1 1' | bc", "", "(standard_in) 1: syntax error\n"],
    ["echo '1+' | bc", "", "(standard_in) 2: syntax error\n"],
    ["printf '1)\\n2\\n' | bc", "2\n", "(standard_in) 1: syntax error\n"],
    ["printf '1+1' | bc", "", "(standard_in) 1: syntax error\n"],
    [
      "printf '\\n5 $ 5\\n' | bc",
      "",
      "(standard_in) 2: illegal character: $\n(standard_in) 2: syntax error\n",
    ],
    ["echo '5 $' | bc", "", "(standard_in) 1: illegal character: $\n"],
    ["echo '2' | bc bad.bc", "2\n", "bad.bc 2: syntax error\n"],
    ["echo 'define 1() {' | bc", "", "(standard_in) 1: syntax error\n"],
    ["echo '{ 1' | bc", "", "(standard_in) 2: syntax error\n"],
  ])("@differential %s is a syntax error", (input, out, err) => {
    expect(run(input)).toMatchObject({ out, err, status: 0 });
  });

  test.each([
    ["1/0", "error", 3, "Divide by zero"],
    ["5/0", "error", 5, "Divide by zero"],
    ["5%0", "error", 5, "Modulo by zero"],
    ["0^-1", "error", 4, "Divide by zero"],
    ["sqrt(-1)", "error", 4, "Square root of a negative number"],
    ["f(1)", "error", 5, "Function f not defined."],
    ["ibase=1", "warning", 3, "ibase too small, set to 2"],
    ["ibase=20", "warning", 6, "ibase too large, set to 16"],
    ["scale=-1", "warning", 4, "negative scale, set to 0"],
    ["a[-1]=1", "error", 0, "Array a subscript out of bounds."],
  ])("@differential %s is a runtime %s", (program, kind, address, message) => {
    expect(calculate(program)).toMatchObject({
      out: "",
      err: `Runtime ${kind} (func=(main), adr=${String(address)}): ${message}\n`,
      status: 0,
    });
  });

  test("a runtime error ends only its line", () => {
    const result = run("printf '1; 1/0; 2\\n3\\n' | bc");
    expect(result.out).toBe("1\n3\n");
    expect(calculate("2^1.5")).toMatchObject({
      out: "2\n",
      err: "Runtime warning (func=(main), adr=9): non-zero scale in exponent\n",
    });
    expect(calculate("define z(x) { return 1/x }; z(0)").err).toContain("(func=z, adr=");
    expect(calculate("define z(x) { return x }; z(1,2)").err).toContain(
      "Parameter number mismatch",
    );
    expect(calculate("define z(x) { return x }; z(a[])").err).toContain("Parameter type mismatch");
    expect(calculate("s(1,2)", "-l").err).toContain("Parameter number mismatch");
    expect(calculate("s(x[])", "-l").err).toContain("Parameter type mismatch");
  });

  test.each([
    "while (1) x",
    "define r(x) { return r(x) }; r(1)",
    "9^9^9",
    "read()",
    "scale=9999999",
    "define r(*x[]) { return 1 }",
    "((((((((((".repeat(30),
  ])("%s stops", (program) => {
    expect(calculate(program).notice?.key).toMatch(/not-simulated$/u);
  });

  test("@differential what the library cannot compute in time stops", () => {
    expect(calculate("e(99999)", "-l").notice).toEqual({ key: "command-not-simulated" });
    expect(calculate("j(0,9999)", "-l").notice).toEqual({ key: "command-not-simulated" });
    expect(calculate("s(10^60)", "-l").notice).toEqual({ key: "command-not-simulated" });
  });

  test("options and the prompt", () => {
    expect(run("bc").notice).toEqual({ key: "terminal-input-not-simulated" });
    expect(run("bc -x").err).toMatch(/^bc: invalid option -- 'x'\nusage: bc /u);
    expect(run("bc -s").notice).toEqual({ key: "option-not-simulated", option: "-s" });
  });
});
