// The calculator `bc` 1.07.1: runs programs from files and from standard input, with numbers of
// any size, variables, arrays, functions and the mathematics library (`-l`). Not simulated are
// typing at bc's own prompt, `read()`, `random()`, and arrays passed by reference. A program
// that computes for too long stops with a game notice.

import type { CommandInvocation } from "../command-registry";
import type { CommandNotice, CommandResult } from "../interpreter";
import { besselFunction, mathFunction, type MathFunction } from "./bc-math";
import {
  add,
  type BcNumber,
  breakLines,
  compare,
  divide,
  formatNumber,
  fromInteger,
  integerPart,
  lengthOf,
  modulo,
  multiply,
  negate,
  ONE,
  parseNumber,
  power,
  squareRoot,
  subtract,
  withScale,
  ZERO,
} from "./bc-number";
import {
  type BcArgument,
  type BcBinary,
  type BcExpression,
  type BcFunction,
  type BcItem,
  BcParser,
  type BcRelation,
  type BcStatement,
  type BcTarget,
} from "./bc-parse";
import { TERMINAL_INPUT } from "./head-tail";
import { defineUsageCommand, flag } from "./system-options";
import { InputReader } from "./text-input";

const FAILURE = 1;

/** The scale that `-l` sets. */
const MATH_SCALE = 20;

/** `BC_DIM_MAX`, the largest index of an array, and `BC_BASE_MAX` as far as it matters. */
const MAX_INDEX = 16_777_215n;
const MAX_BASE = 1_000_000;

/** Limits against programs that never end: steps, nesting and the digits of a number. */
const MAX_STEPS = 500_000;
const MAX_DEPTH = 1000;
const MAX_DIGITS = 200_000;

const USAGE = `usage: bc [options] [file ...]
  -h  --help         print this usage and exit
  -i  --interactive  force interactive mode
  -l  --mathlib      use the predefined math routines
  -q  --quiet        don't print initial banner
  -s  --standard     non-standard bc constructs are errors
  -w  --warn         warn about non-standard bc constructs
  -v  --version      print version information and exit
`;

const PRINT_ESCAPES: Readonly<Record<string, string>> = {
  a: "\x07",
  b: "\b",
  f: "\f",
  n: "\n",
  q: '"',
  r: "\r",
  t: "\t",
  "\\": "\\",
};

const NOT_SIMULATED: CommandNotice = { key: "command-not-simulated" };

/** Ends the line that runs with a message. */
class RuntimeProblem extends Error {
  constructor(
    message: string,
    readonly address: number,
  ) {
    super(message);
  }
}

/** Ends the program: `halt`, or something that the game does not simulate. */
class ProgramEnd extends Error {
  constructor(readonly notice: CommandNotice | undefined) {
    super("the end of the program");
  }
}

/** How a statement ended. */
type Flow = "next" | "break" | "continue" | "return";

type BcArray = Map<bigint, BcNumber>;

class Machine {
  private readonly variables = new Map<string, BcNumber>();
  private readonly arrays = new Map<string, BcArray>();
  private readonly functions = new Map<string, BcFunction>();
  private scale: number;
  private inputBase = 10;
  private outputBase = 10;
  private last = ZERO;
  private returned = ZERO;
  /** The function that runs, for messages. */
  private current = "(main)";
  private column = 0;
  private steps = 0;
  private depth = 0;

  constructor(
    private readonly hasLibrary: boolean,
    private readonly stdout: (text: string) => void,
    private readonly stderr: (text: string) => void,
  ) {
    this.scale = hasLibrary ? MATH_SCALE : 0;
  }

  define(definition: BcFunction): void {
    this.functions.set(definition.name, definition);
  }

  /** Runs the statements of one line; a runtime error ends only this line. */
  runLine(statements: readonly BcStatement[]): void {
    this.current = "(main)";
    this.depth = 0;
    try {
      this.runAll(statements);
    } catch (problem) {
      if (!(problem instanceof RuntimeProblem)) {
        throw problem;
      }
      this.report("error", problem.message, problem.address);
    }
  }

  private report(kind: "error" | "warning", message: string, address: number): void {
    this.stderr(`Runtime ${kind} (func=${this.current}, adr=${String(address)}): ${message}\n`);
  }

  private write(text: string): void {
    const broken = breakLines(text, this.column);
    this.column = broken.column;
    this.stdout(broken.text);
  }

  private runAll(statements: readonly BcStatement[]): Flow {
    for (const statement of statements) {
      const flow = this.run(statement);
      if (flow !== "next") {
        return flow;
      }
    }
    return "next";
  }

  private count(): void {
    this.steps++;
    if (this.steps > MAX_STEPS || this.depth > MAX_DEPTH) {
      throw new ProgramEnd(NOT_SIMULATED);
    }
  }

  private run(statement: BcStatement): Flow {
    this.count();
    switch (statement.kind) {
      case "expression": {
        const { value } = statement;
        const result = this.evaluate(value);
        const isSilent =
          value.kind === "assign" ||
          (value.kind === "call" && this.functions.get(value.name)?.isVoid === true);
        if (!isSilent) {
          this.write(`${formatNumber(result, this.outputBase)}\n`);
          this.last = result;
        }
        return "next";
      }
      case "text":
        this.write(statement.text);
        return "next";
      case "print":
        for (const item of statement.items) {
          if (typeof item === "string") {
            this.write(
              item.replace(/\\([^])/gu, (_all, letter: string) => PRINT_ESCAPES[letter] ?? ""),
            );
          } else {
            this.last = this.evaluate(item);
            this.write(formatNumber(this.last, this.outputBase));
          }
        }
        return "next";
      case "block":
        return this.runAll(statement.body);
      case "if":
        if (this.isTrue(statement.condition)) {
          return this.run(statement.body);
        }
        return statement.otherwise === undefined ? "next" : this.run(statement.otherwise);
      case "loop": {
        const { start, condition, step, body } = statement;
        if (start !== undefined) {
          this.evaluate(start);
        }
        while (condition === undefined || this.isTrue(condition)) {
          const flow = this.run(body);
          if (flow === "return") {
            return flow;
          }
          if (flow === "break") {
            break;
          }
          if (step !== undefined) {
            this.evaluate(step);
          }
        }
        return "next";
      }
      case "halt":
        throw new ProgramEnd(undefined);
      case "return":
        this.returned = statement.value === undefined ? ZERO : this.evaluate(statement.value);
        return "return";
      case "break":
      case "continue":
        return statement.kind;
    }
  }

  private isTrue(expression: BcExpression): boolean {
    return this.evaluate(expression).digits !== 0n;
  }

  private evaluate(expression: BcExpression): BcNumber {
    this.depth++;
    this.count();
    const result = this.value(expression);
    this.depth--;
    if (result.scale > MAX_DIGITS) {
      throw new ProgramEnd(NOT_SIMULATED);
    }
    return result;
  }

  private value(expression: BcExpression): BcNumber {
    switch (expression.kind) {
      case "number":
        return parseNumber(expression.text, this.inputBase);
      case "variable":
      case "special":
      case "element":
        return this.read(expression, this.indexOf(expression));
      case "group":
        return this.evaluate(expression.operand);
      case "negative":
        return negate(this.evaluate(expression.operand));
      case "not":
        return this.isTrue(expression.operand) ? ZERO : ONE;
      case "logic": {
        const left = this.isTrue(expression.left);
        const isDecided = expression.operator === "||" ? left : !left;
        return (isDecided ? left : this.isTrue(expression.right)) ? ONE : ZERO;
      }
      case "relation": {
        const left = this.evaluate(expression.left);
        const order = compare(left, this.evaluate(expression.right));
        return holds(expression.operator, order) ? ONE : ZERO;
      }
      case "binary": {
        const left = this.evaluate(expression.left);
        const right = this.evaluate(expression.right);
        return this.calculate(expression.operator, left, right, expression.address);
      }
      case "assign": {
        const { target, operator, address } = expression;
        const index = this.indexOf(target);
        const before = operator === undefined ? ZERO : this.read(target, index);
        const value = this.evaluate(expression.value);
        const result =
          operator === undefined ? value : this.calculate(operator, before, value, address);
        return this.assign(target, index, result, address);
      }
      case "step": {
        const { target, amount, isPostfix, address } = expression;
        const index = this.indexOf(target);
        const before = this.read(target, index);
        const after = this.assign(target, index, add(before, fromInteger(amount)), address);
        return isPostfix ? before : after;
      }
      case "builtin": {
        const operand = this.evaluate(expression.operand);
        if (expression.name === "length") {
          return fromInteger(lengthOf(operand));
        }
        if (expression.name === "scale") {
          return fromInteger(operand.scale);
        }
        if (operand.digits < 0n) {
          throw new RuntimeProblem("Square root of a negative number", expression.address);
        }
        return squareRoot(operand, this.scale);
      }
      case "call":
        return this.call(expression.name, expression.args, expression.address);
    }
  }

  private calculate(
    operator: BcBinary,
    left: BcNumber,
    right: BcNumber,
    address: number,
  ): BcNumber {
    switch (operator) {
      case "+":
        return add(left, right);
      case "-":
        return subtract(left, right);
      case "*":
        this.checkSize(lengthOf(left) + lengthOf(right));
        return multiply(left, right, this.scale);
      case "/":
      case "%":
        if (right.digits === 0n) {
          throw new RuntimeProblem(operator === "/" ? "Divide by zero" : "Modulo by zero", address);
        }
        return (operator === "/" ? divide : modulo)(left, right, this.scale);
      case "^": {
        if (right.scale > 0 && right.digits % 10n ** BigInt(right.scale) !== 0n) {
          this.report("warning", "non-zero scale in exponent", address);
        }
        const exponent = integerPart(right);
        if (left.digits === 0n && exponent < 0n) {
          throw new RuntimeProblem("Divide by zero", address);
        }
        const count = exponent < 0n ? -exponent : exponent;
        const isUnit = left.scale === 0 && left.digits >= -1n && left.digits <= 1n;
        this.checkSize(isUnit ? 1 : lengthOf(left) * Number(count));
        if (isUnit) {
          // 0, 1 and -1 stay small with every exponent.
          return power(left, count === 0n ? 0n : 2n - (count % 2n), this.scale);
        }
        return power(left, exponent, this.scale);
      }
    }
  }

  private checkSize(digits: number): void {
    if (digits > MAX_DIGITS) {
      throw new ProgramEnd(NOT_SIMULATED);
    }
  }

  /** The index of an array element; 0 for everything else. */
  private indexOf(target: BcTarget): bigint {
    if (target.kind !== "element") {
      return 0n;
    }
    const index = integerPart(this.evaluate(target.index));
    if (index < 0n || index > MAX_INDEX) {
      throw new RuntimeProblem(`Array ${target.name} subscript out of bounds.`, 0);
    }
    return index;
  }

  private read(target: BcTarget, index: bigint): BcNumber {
    switch (target.kind) {
      case "variable":
        return this.variables.get(target.name) ?? ZERO;
      case "element":
        return this.arrays.get(target.name)?.get(index) ?? ZERO;
      case "special":
        switch (target.name) {
          case "scale":
            return fromInteger(this.scale);
          case "ibase":
            return fromInteger(this.inputBase);
          case "obase":
            return fromInteger(this.outputBase);
          case "last":
            return this.last;
        }
    }
  }

  private assign(target: BcTarget, index: bigint, value: BcNumber, address: number): BcNumber {
    switch (target.kind) {
      case "variable":
        this.variables.set(target.name, value);
        break;
      case "element": {
        const array = this.arrays.get(target.name) ?? new Map<bigint, BcNumber>();
        this.arrays.set(target.name, array.set(index, value));
        break;
      }
      case "special":
        this.assignSpecial(target.name, value, address);
        break;
    }
    return value;
  }

  private assignSpecial(
    name: "scale" | "ibase" | "obase" | "last",
    value: BcNumber,
    address: number,
  ): void {
    if (name === "last") {
      this.last = value;
      return;
    }
    const minimum = name === "scale" ? 0 : 2;
    const maximum = name === "scale" ? MAX_DIGITS : name === "ibase" ? 16 : MAX_BASE;
    let number = Number(integerPart(value));
    if (number < minimum) {
      const problem = name === "scale" ? "negative scale" : `${name} too small`;
      this.report("warning", `${problem}, set to ${String(minimum)}`, address);
      number = minimum;
    } else if (number > maximum) {
      if (name !== "ibase") {
        throw new ProgramEnd(NOT_SIMULATED);
      }
      this.report("warning", "ibase too large, set to 16", address);
      number = maximum;
    }
    if (name === "scale") {
      this.scale = number;
    } else if (name === "ibase") {
      this.inputBase = number;
    } else {
      this.outputBase = number;
    }
  }

  private call(name: string, args: readonly BcArgument[], address: number): BcNumber {
    const definition = this.functions.get(name);
    if (definition === undefined) {
      return this.callLibrary(name, args, address);
    }
    const { parameters, locals, body } = definition;
    if (parameters.length !== args.length) {
      throw new RuntimeProblem("Parameter number mismatch", address);
    }
    const values = args.map((argument, index) => {
      const isArray = argument.kind === "array";
      if (isArray !== parameters[index]?.isArray) {
        throw new RuntimeProblem(
          `Parameter type mismatch, parameter ${parameters[index]?.name ?? ""}.`,
          address,
        );
      }
      return isArray ? new Map(this.arrays.get(argument.name) ?? []) : this.evaluate(argument);
    });
    // The names of a function hide the values from outside until it returns.
    const names = [...parameters, ...locals];
    const saved = names.map(({ name: local, isArray }) =>
      isArray ? this.arrays.get(local) : this.variables.get(local),
    );
    const set = (index: number, value: BcNumber | BcArray | undefined): void => {
      const local = names[index]?.name ?? "";
      if (value instanceof Map) {
        this.arrays.set(local, value);
      } else if (names[index]?.isArray === true) {
        this.arrays.delete(local);
      } else {
        this.variables.set(local, value ?? ZERO);
      }
    };
    const caller = this.current;
    names.forEach((_, index) => {
      set(index, values[index]);
    });
    this.current = name;
    this.returned = ZERO;
    this.depth += 5;
    try {
      this.runAll(body);
      this.current = caller;
    } finally {
      for (let index = names.length - 1; index >= 0; index--) {
        set(index, saved[index]);
      }
    }
    this.depth -= 5;
    return this.returned;
  }

  /** The functions of `-l`, which a program may replace with its own. */
  private callLibrary(name: string, args: readonly BcArgument[], address: number): BcNumber {
    const isOne = isMathFunction(name);
    if (!this.hasLibrary || (!isOne && name !== "j")) {
      throw new RuntimeProblem(`Function ${name} not defined.`, address);
    }
    const values = args.map((argument) => {
      if (argument.kind === "array") {
        throw new RuntimeProblem("Parameter type mismatch, parameter x.", address);
      }
      return this.evaluate(argument);
    });
    const [first, second] = values;
    if (first === undefined || values.length !== (isOne ? 1 : 2)) {
      throw new RuntimeProblem("Parameter number mismatch", address);
    }
    const result = isOne
      ? mathFunction(name, first, this.scale)
      : besselFunction(first, second ?? ZERO, this.scale);
    if (result === undefined) {
      throw new ProgramEnd(NOT_SIMULATED);
    }
    return withScale(result, this.scale);
  }
}

function isMathFunction(name: string): name is MathFunction {
  return ["s", "c", "a", "l", "e"].includes(name);
}

function holds(operator: BcRelation, order: number): boolean {
  switch (operator) {
    case "==":
      return order === 0;
    case "!=":
      return order !== 0;
    case "<":
      return order < 0;
    case "<=":
      return order <= 0;
    case ">":
      return order > 0;
    case ">=":
      return order >= 0;
  }
}

type BcOption =
  "compile" | "help" | "interactive" | "mathlib" | "quiet" | "standard" | "version" | "warn";

export const bc = defineUsageCommand<BcOption>({
  name: "bc",
  options: [
    flag("compile", "c"),
    flag("help", "h"),
    flag("interactive", "i"),
    flag("mathlib", "l"),
    flag("quiet", "q"),
    flag("standard", "s"),
    flag("version", "v"),
    flag("warn", "w"),
  ],
  simulated: ["mathlib", "quiet"],
  usageErrorStatus: FAILURE,
  usage: () => USAGE,
  run: (invocation) => {
    const { options, operands, stdout, stderr } = invocation;
    const hasLibrary = options.some((option) => option.id === "mathlib");
    const machine = new Machine(hasLibrary, stdout, stderr);
    const reader = new InputReader(invocation);
    for (const operand of operands) {
      const input = reader.readFile(operand);
      if (input.kind !== "text") {
        stderr(`File ${operand} is unavailable.\n`);
        return { exitStatus: FAILURE };
      }
      const result = runProgram(invocation, machine, new BcParser(input.text, operand));
      if (result !== undefined) {
        return result;
      }
    }
    const input = reader.readStdin();
    if (input.kind === "terminal") {
      return TERMINAL_INPUT;
    }
    const program = input.kind === "text" ? input.text : "";
    return (
      runProgram(invocation, machine, new BcParser(program, "(standard_in)")) ?? { exitStatus: 0 }
    );
  },
});

/** Runs a program to its end; returns a result if it ends the whole command. */
function runProgram(
  { stderr }: CommandInvocation,
  machine: Machine,
  parser: BcParser,
): CommandResult | undefined {
  for (;;) {
    const item: BcItem = parser.next();
    switch (item.kind) {
      case "end":
        return undefined;
      case "quit":
        return { exitStatus: 0 };
      case "not-simulated":
        return { stop: NOT_SIMULATED };
      case "error":
        stderr(item.messages.map((message) => `${message}\n`).join(""));
        break;
      case "function":
        machine.define(item.definition);
        break;
      case "line":
        try {
          machine.runLine(item.statements);
        } catch (end) {
          if (!(end instanceof ProgramEnd)) {
            throw end;
          }
          return end.notice === undefined ? { exitStatus: 0 } : { stop: end.notice };
        }
    }
  }
}
