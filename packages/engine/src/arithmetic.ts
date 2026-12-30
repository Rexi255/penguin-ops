// Arithmetic of bash (`let`), following bash 5.2's `expr.c`: 64-bit integers with the operators
// of C, `**`, assignments and numbers in any base. A variable without a value is 0, and the text
// of a variable is an expression itself. Arrays are not simulated.

import { isCSpace } from "./c-space";

/** Access to the shell variables for `evaluateArithmetic`. */
export interface ArithmeticVariables {
  readonly get: (name: string) => string | undefined;
  /** Sets a variable; returns whether it could, which is not so for a readonly one. */
  readonly set: (name: string, value: string) => boolean;
}

export type ArithmeticResult =
  | { readonly kind: "value"; readonly value: bigint }
  /** Bash's message, such as `1/0: division by 0 (error token is "0")`. */
  | { readonly kind: "error"; readonly message: string }
  /** An assignment to the readonly variable `name`. */
  | { readonly kind: "readonly"; readonly name: string }
  /** An array element, which the game does not simulate. */
  | { readonly kind: "array" };

/**
 * How deep variables and parentheses may be nested. Bash's `MAX_EXPR_RECURSION_LEVEL` is 1024,
 * more than the stack of a JavaScript engine holds here.
 */
const MAX_DEPTH = 256;

/** The digits of bases above 36 in order; up to 36, upper and lower case are the same. */
const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ@_";
const MAX_BASE = 64;

/** All operators, longer ones first. */
const OPERATORS = [
  ..."<<= >>= ** == != <= >= << >> && || ++ -- += -= *= /= %= &= ^= |=".split(" "),
  ...Array.from("+-*/%=<>&|^!~?:(),"),
];

const ASSIGNMENTS: ReadonlySet<string> = new Set("= += -= *= /= %= &= ^= |= <<= >>=".split(" "));

/** The binary operators from `||` to `%` with their precedence; higher binds tighter. */
const PRECEDENCE: ReadonlyMap<string, number> = new Map(
  ["||", "&&", "|", "^", "&", "== !=", "< > <= >=", "<< >>", "+ -", "* / %"].flatMap(
    (operators, level) => operators.split(" ").map((operator) => [operator, level] as const),
  ),
);

/** Ends an evaluation with a result that is not a value. */
class ArithmeticFailure extends Error {
  constructor(readonly result: ArithmeticResult) {
    super("arithmetic error");
  }
}

/** Evaluates `expression`; assignments in it go to `variables` at once, also before an error. */
export function evaluateArithmetic(
  expression: string,
  variables: ArithmeticVariables,
): ArithmeticResult {
  try {
    return { kind: "value", value: new Evaluation(expression, variables, 0).run() };
  } catch (failure) {
    if (failure instanceof ArithmeticFailure) {
      return failure.result;
    }
    throw failure;
  }
}

type Token =
  | { readonly kind: "end" }
  | { readonly kind: "operator"; readonly text: string }
  | { readonly kind: "number"; readonly value: bigint }
  | { readonly kind: "name"; readonly name: string };

class Evaluation {
  private position = 0;
  /** Where the last token starts, which bash's messages quote as the error token. */
  private tokenStart = 0;
  private token: Token = { kind: "end" };
  /** Above 0 in a branch that is only read, such as the right side of `0 && x++`. */
  private skipping = 0;

  constructor(
    private readonly text: string,
    private readonly variables: ArithmeticVariables,
    private depth: number,
  ) {}

  run(): bigint {
    if (this.depth > MAX_DEPTH) {
      this.fail("expression recursion level exceeded");
    }
    this.next();
    if (this.token.kind === "end") {
      return 0n;
    }
    const value = this.comma();
    if (!this.atEnd()) {
      this.fail("syntax error in expression");
    }
    return value;
  }

  private atEnd(): boolean {
    return this.token.kind === "end";
  }

  private fail(message: string): never {
    const expression = this.text.trimStart();
    const token = this.text.slice(this.tokenStart);
    throw new ArithmeticFailure({
      kind: "error",
      message: `${expression}: ${message} (error token is "${token}")`,
    });
  }

  private next(): void {
    while (isCSpace(this.text.charAt(this.position))) {
      this.position++;
    }
    const rest = this.text.slice(this.position);
    if (rest === "") {
      this.token = { kind: "end" };
      return;
    }
    this.tokenStart = this.position;
    const [name] = /^[A-Za-z_][A-Za-z0-9_]*/u.exec(rest) ?? [];
    if (name !== undefined) {
      this.position += name.length;
      if (this.text.charAt(this.position) === "[") {
        throw new ArithmeticFailure({ kind: "array" });
      }
      this.token = { kind: "name", name };
      return;
    }
    const [number] = /^[0-9][A-Za-z0-9_#@]*/u.exec(rest) ?? [];
    if (number !== undefined) {
      this.position += number.length;
      this.token = { kind: "number", value: this.number(number) };
      return;
    }
    const operator = OPERATORS.find((candidate) => rest.startsWith(candidate));
    const previous = this.token;
    if (operator === undefined) {
      const afterOperator =
        previous.kind === "end" || (previous.kind === "operator" && previous.text !== ")");
      return this.fail(
        `syntax error: ${afterOperator ? "operand expected" : "invalid arithmetic operator"}`,
      );
    }
    // `++` and `--` need a variable beside them; otherwise they are two signs.
    const isStep = operator === "++" || operator === "--";
    const hasVariable = previous.kind === "name" || /^..\s*[A-Za-z_]/u.test(rest);
    const text = isStep && !hasVariable ? operator.charAt(0) : operator;
    this.position += text.length;
    this.token = { kind: "operator", text };
  }

  /** A number: decimal, octal after `0`, hexadecimal after `0x`, or `BASE#DIGITS`. */
  private number(text: string): bigint {
    const hash = text.indexOf("#");
    let base = 10;
    let digits = text;
    if (hash >= 0) {
      base = /^[1-9][0-9]*$/u.test(text.slice(0, hash)) ? Number(text.slice(0, hash)) : 0;
      if (base < 2 || base > MAX_BASE) {
        this.fail("invalid arithmetic base");
      }
      digits = text.slice(hash + 1);
      if (digits === "") {
        this.fail("invalid integer constant");
      }
    } else if (/^0[xX]/u.test(text)) {
      base = 16;
      digits = text.slice(2);
    } else if (text.startsWith("0")) {
      base = 8;
    }
    let value = 0n;
    for (const character of base <= 36 ? digits.toLowerCase() : digits) {
      const digit = DIGITS.indexOf(character);
      if (digit < 0) {
        this.fail("invalid number");
      }
      if (digit >= base) {
        this.fail("value too great for base");
      }
      value = BigInt.asIntN(64, value * BigInt(base) + BigInt(digit));
    }
    return value;
  }

  private isOperator(text: string): boolean {
    return this.token.kind === "operator" && this.token.text === text;
  }

  private comma(): bigint {
    let value = this.assignment();
    while (this.isOperator(",")) {
      this.next();
      value = this.assignment();
    }
    return value;
  }

  private assignment(): bigint {
    // A name before an assignment operator is a target, everything else a value.
    const { token } = this;
    if (token.kind === "name") {
      const state = { position: this.position, tokenStart: this.tokenStart };
      this.next();
      const operator = this.token;
      if (operator.kind === "operator" && ASSIGNMENTS.has(operator.text)) {
        const before = operator.text === "=" ? 0n : this.variable(token.name);
        this.next();
        const operandStart = this.tokenStart;
        const right = this.assignment();
        const value =
          operator.text === "="
            ? right
            : this.apply(operator.text.slice(0, -1), before, right, operandStart);
        this.store(token.name, value);
        return value;
      }
      this.position = state.position;
      this.tokenStart = state.tokenStart;
      this.token = token;
    }
    const value = this.conditional();
    if (this.token.kind === "operator" && ASSIGNMENTS.has(this.token.text)) {
      this.fail("attempted assignment to non-variable");
    }
    return value;
  }

  private store(name: string, value: bigint): void {
    if (this.skipping === 0 && !this.variables.set(name, String(value))) {
      throw new ArithmeticFailure({ kind: "readonly", name });
    }
  }

  /** Runs `read` without effects if `skip` is true. */
  private branch(skip: boolean, read: () => bigint): bigint {
    this.skipping += skip ? 1 : 0;
    const value = read();
    this.skipping -= skip ? 1 : 0;
    return value;
  }

  private conditional(): bigint {
    const condition = this.binary(0);
    if (!this.isOperator("?")) {
      return condition;
    }
    this.next();
    if (this.atEnd() || this.isOperator(":")) {
      this.fail("expression expected");
    }
    const first = this.branch(condition === 0n, () => this.comma());
    if (!this.isOperator(":")) {
      this.fail("`:' expected for conditional expression");
    }
    this.next();
    if (this.atEnd()) {
      this.fail("expression expected");
    }
    const second = this.branch(condition !== 0n, () => this.conditional());
    return condition === 0n ? second : first;
  }

  private binary(minimum: number): bigint {
    let left = this.power();
    for (;;) {
      const operator = this.token.kind === "operator" ? this.token.text : "";
      const precedence = PRECEDENCE.get(operator);
      if (precedence === undefined || precedence < minimum) {
        return left;
      }
      this.next();
      const operandStart = this.tokenStart;
      const skip = operator === "&&" ? left === 0n : operator === "||" && left !== 0n;
      const right = this.branch(skip, () => this.binary(precedence + 1));
      left = this.apply(operator, left, right, operandStart);
    }
  }

  private power(): bigint {
    const base = this.unary();
    if (!this.isOperator("**")) {
      return base;
    }
    this.next();
    const exponent = this.power();
    if (exponent < 0n) {
      this.fail("exponent less than 0");
    }
    let result = 1n;
    let square = base;
    for (let rest = exponent; rest > 0n; rest >>= 1n) {
      result = (rest & 1n) === 1n ? BigInt.asIntN(64, result * square) : result;
      square = BigInt.asIntN(64, square * square);
    }
    return result;
  }

  private unary(): bigint {
    const { token } = this;
    if (token.kind !== "operator") {
      return this.primary();
    }
    switch (token.text) {
      case "!":
        this.next();
        return this.nested(() => this.unary()) === 0n ? 1n : 0n;
      case "~":
        this.next();
        return ~this.nested(() => this.unary());
      case "-":
        this.next();
        return BigInt.asIntN(64, -this.nested(() => this.unary()));
      case "+":
        this.next();
        return this.nested(() => this.unary());
      default:
        return this.primary();
    }
  }

  /** Reads something nested, up to the depth at which bash gives up. */
  private nested(read: () => bigint): bigint {
    this.depth++;
    if (this.depth > MAX_DEPTH) {
      this.fail("expression recursion level exceeded");
    }
    const value = read();
    this.depth--;
    return value;
  }

  private primary(): bigint {
    const { token } = this;
    switch (token.kind) {
      case "number":
        this.next();
        return token.value;
      case "name": {
        const value = this.variable(token.name);
        this.next();
        if (this.isOperator("++") || this.isOperator("--")) {
          const step = this.isOperator("++") ? 1n : -1n;
          this.next();
          this.store(token.name, BigInt.asIntN(64, value + step));
        }
        return value;
      }
      case "end":
        return this.fail("syntax error: operand expected");
      case "operator":
        break;
    }
    if (token.text === "(") {
      this.next();
      const value = this.nested(() => this.comma());
      if (!this.isOperator(")")) {
        this.fail("missing `)'");
      }
      this.next();
      return value;
    }
    if (token.text === "++" || token.text === "--") {
      this.next();
      const target = this.token;
      if (target.kind !== "name") {
        return this.fail("identifier expected after pre-increment or pre-decrement");
      }
      const step = token.text === "++" ? 1n : -1n;
      const value = BigInt.asIntN(64, this.variable(target.name) + step);
      this.store(target.name, value);
      this.next();
      return value;
    }
    return this.fail("syntax error: operand expected");
  }

  private variable(name: string): bigint {
    const text = this.variables.get(name) ?? "";
    return this.skipping > 0 ? 0n : new Evaluation(text, this.variables, this.depth + 1).run();
  }

  private apply(operator: string, left: bigint, right: bigint, operandStart: number): bigint {
    const truth = (value: boolean): bigint => (value ? 1n : 0n);
    switch (operator) {
      case "||":
        return truth(left !== 0n || right !== 0n);
      case "&&":
        return truth(left !== 0n && right !== 0n);
      case "==":
        return truth(left === right);
      case "!=":
        return truth(left !== right);
      case "<":
        return truth(left < right);
      case ">":
        return truth(left > right);
      case "<=":
        return truth(left <= right);
      case ">=":
        return truth(left >= right);
      case "/":
      case "%":
        if (right === 0n) {
          if (this.skipping > 0) {
            return 0n;
          }
          this.tokenStart = operandStart;
          this.fail("division by 0");
        }
        return BigInt.asIntN(64, operator === "/" ? left / right : left % right);
      default:
        return BigInt.asIntN(64, integerOperation(operator, left, right));
    }
  }
}

/** The operators that always give a result; the caller keeps its lowest 64 bits. */
function integerOperation(operator: string, left: bigint, right: bigint): bigint {
  // The processor takes the shift modulo 64.
  const shift = right & 63n;
  switch (operator) {
    case "+":
      return left + right;
    case "-":
      return left - right;
    case "*":
      return left * right;
    case "&":
      return left & right;
    case "^":
      return left ^ right;
    case "|":
      return left | right;
    case "<<":
      return left << shift;
    default:
      return left >> shift;
  }
}
