// The parser of `awk` (mawk 1.3.4): it turns the tokens of a program into a tree of rules and
// functions, with the precedence of the POSIX grammar. An assignment is read wherever a variable
// stands before `=`, as the grammar allows it (`NR == 1 || x = $1`). In `print a > "file"` the
// sign `>` is a redirection, unless it stands in parentheses.

import { type AwkToken, AwkSyntaxError, type BuiltinFunction, tokenizeAwk } from "./awk-tokens";

export type ArithmeticOperator = "+" | "-" | "*" | "/" | "%" | "^";
export type ComparisonOperator = "<" | "<=" | "==" | "!=" | ">" | ">=";

/** Something a value can be stored in. */
export type AwkTarget =
  | { readonly kind: "variable"; readonly name: string }
  | { readonly kind: "element"; readonly array: string; readonly keys: readonly AwkExpression[] }
  | { readonly kind: "field"; readonly index: AwkExpression };

export type AwkExpression =
  | AwkTarget
  | { readonly kind: "number"; readonly value: number }
  | { readonly kind: "string"; readonly value: string }
  /** `/source/`: whether `$0` matches, or the pattern itself for `~` and functions. */
  | { readonly kind: "regex"; readonly source: string }
  | {
      readonly kind: "assign";
      readonly target: AwkTarget;
      /** The operator of `+=` and the others; missing for `=`. */
      readonly operator: ArithmeticOperator | undefined;
      readonly value: AwkExpression;
    }
  | {
      readonly kind: "conditional";
      readonly condition: AwkExpression;
      readonly yes: AwkExpression;
      readonly no: AwkExpression;
    }
  | {
      readonly kind: "logical";
      readonly operator: "&&" | "||";
      readonly left: AwkExpression;
      readonly right: AwkExpression;
    }
  | {
      readonly kind: "arithmetic";
      readonly operator: ArithmeticOperator;
      readonly left: AwkExpression;
      readonly right: AwkExpression;
    }
  | {
      readonly kind: "comparison";
      readonly operator: ComparisonOperator;
      readonly left: AwkExpression;
      readonly right: AwkExpression;
    }
  | { readonly kind: "concatenation"; readonly left: AwkExpression; readonly right: AwkExpression }
  | {
      readonly kind: "match";
      readonly negated: boolean;
      readonly text: AwkExpression;
      readonly pattern: AwkExpression;
    }
  | { readonly kind: "in"; readonly keys: readonly AwkExpression[]; readonly array: string }
  | { readonly kind: "unary"; readonly operator: "-" | "+" | "!"; readonly value: AwkExpression }
  /** `++x`, `--x`, `x++` and `x--`. */
  | {
      readonly kind: "step";
      readonly target: AwkTarget;
      readonly by: 1 | -1;
      readonly prefix: boolean;
    }
  | { readonly kind: "call"; readonly name: string; readonly args: readonly AwkExpression[] }
  | {
      readonly kind: "builtin";
      readonly name: BuiltinFunction;
      readonly args: readonly AwkExpression[];
    }
  | {
      readonly kind: "getline";
      readonly target: AwkTarget | undefined;
      readonly file: AwkExpression | undefined;
    }
  /** `command | getline`, which the game does not simulate. */
  | { readonly kind: "command-getline" };

export interface AwkRedirection {
  readonly kind: ">" | ">>" | "|";
  readonly target: AwkExpression;
}

export type AwkStatement =
  | { readonly kind: "block"; readonly statements: readonly AwkStatement[] }
  | { readonly kind: "expression"; readonly expression: AwkExpression }
  | {
      readonly kind: "print";
      readonly formatted: boolean;
      readonly args: readonly AwkExpression[];
      readonly redirection: AwkRedirection | undefined;
    }
  | {
      readonly kind: "if";
      readonly condition: AwkExpression;
      readonly yes: AwkStatement;
      readonly no: AwkStatement | undefined;
    }
  | { readonly kind: "while"; readonly condition: AwkExpression; readonly body: AwkStatement }
  | { readonly kind: "do"; readonly condition: AwkExpression; readonly body: AwkStatement }
  | {
      readonly kind: "for";
      readonly start: AwkStatement | undefined;
      readonly condition: AwkExpression | undefined;
      readonly step: AwkStatement | undefined;
      readonly body: AwkStatement;
    }
  | {
      readonly kind: "for-in";
      readonly variable: string;
      readonly array: string;
      readonly body: AwkStatement;
    }
  | {
      readonly kind: "delete";
      readonly array: string;
      /** Missing for `delete array`, which empties the array. */
      readonly keys: readonly AwkExpression[] | undefined;
    }
  | { readonly kind: "exit" | "return"; readonly value: AwkExpression | undefined }
  | { readonly kind: "break" | "continue" | "next" | "nextfile" };

export type AwkPattern =
  | { readonly kind: "always" }
  | { readonly kind: "expression"; readonly expression: AwkExpression }
  | { readonly kind: "range"; readonly from: AwkExpression; readonly to: AwkExpression };

export interface AwkRule {
  readonly pattern: AwkPattern;
  /** Missing for a pattern alone, which prints the record. */
  readonly action: AwkStatement | undefined;
}

export interface AwkFunction {
  readonly parameters: readonly string[];
  readonly body: AwkStatement;
}

export interface AwkProgram {
  readonly begin: readonly AwkStatement[];
  readonly rules: readonly AwkRule[];
  readonly end: readonly AwkStatement[];
  readonly functions: ReadonlyMap<string, AwkFunction>;
  /** The regular expressions `/.../`, which mawk compiles before it runs the program. */
  readonly regexes: readonly { readonly source: string; readonly line: number }[];
}

/** The program is nested too deeply for the game. */
export class AwkTooComplex extends Error {
  constructor() {
    super("the program is too complex for the game");
  }
}

/** The deepest nesting of parentheses, blocks and chains of operators. */
const MAX_DEPTH = 150;

/** The number of arguments a function of mawk takes: the least and the most. */
const ARGUMENT_COUNTS: Readonly<Record<BuiltinFunction, readonly [number, number]>> = {
  atan2: [2, 2],
  close: [1, 1],
  cos: [1, 1],
  exp: [1, 1],
  fflush: [0, 1],
  gsub: [2, 3],
  index: [2, 2],
  int: [1, 1],
  length: [0, 1],
  log: [1, 1],
  match: [2, 2],
  mktime: [1, 1],
  rand: [0, 0],
  sin: [1, 1],
  split: [2, 3],
  sprintf: [1, 255],
  sqrt: [1, 1],
  srand: [0, 1],
  strftime: [0, 3],
  sub: [2, 3],
  substr: [2, 3],
  system: [1, 1],
  systime: [0, 0],
  tolower: [1, 1],
  toupper: [1, 1],
};

const ASSIGNMENTS: ReadonlyMap<string, ArithmeticOperator | undefined> = new Map([
  ["=", undefined],
  ["+=", "+"],
  ["-=", "-"],
  ["*=", "*"],
  ["/=", "/"],
  ["%=", "%"],
  ["^=", "^"],
]);

/** Parses `program`; throws an `AwkSyntaxError` with mawk's message for an invalid one. */
export function parseAwk(program: string): AwkProgram {
  return new AwkParser(tokenizeAwk(program)).parse();
}

class AwkParser {
  private index = 0;
  private depth = 0;
  /** Whether `>` redirects the output of `print` here instead of comparing. */
  private redirects = false;
  private readonly functions = new Map<string, AwkFunction>();
  private readonly calls: { readonly name: string; readonly line: number }[] = [];
  private readonly regexes: { readonly source: string; readonly line: number }[] = [];
  /** What each global name is, once its use shows it. */
  private readonly kinds = new Map<string, "variable" | "array">();
  /** The part of the program that is being read, which decides about `next` and `return`. */
  private scope: "BEGIN" | "END" | "main" | "function" = "main";
  private parameters: readonly string[] = [];
  private loops = 0;

  constructor(private readonly tokens: readonly AwkToken[]) {}

  parse(): AwkProgram {
    const begin: AwkStatement[] = [];
    const end: AwkStatement[] = [];
    const rules: AwkRule[] = [];
    this.skipSeparators();
    while (this.token.kind !== "end") {
      if (this.take("function")) {
        this.functionDefinition();
      } else if (this.at("BEGIN") || this.at("END")) {
        this.scope = this.at("BEGIN") ? "BEGIN" : "END";
        this.index++;
        (this.scope === "BEGIN" ? begin : end).push(this.block());
        this.scope = "main";
      } else {
        rules.push(this.rule());
      }
      this.skipSeparators();
    }
    for (const { name, line } of this.calls) {
      if (!this.functions.has(name)) {
        throw new AwkSyntaxError(line, `function ${name} never defined`);
      }
    }
    return { begin, rules, end, functions: this.functions, regexes: this.regexes };
  }

  private get token(): AwkToken {
    return this.tokens[this.index] ?? { kind: "end", line: 1 };
  }

  private at(symbol: string): boolean {
    const { token } = this;
    return token.kind === "symbol" && token.symbol === symbol;
  }

  private take(symbol: string): boolean {
    if (!this.at(symbol)) {
      return false;
    }
    this.index++;
    return true;
  }

  private expect(symbol: string): void {
    if (!this.take(symbol)) {
      throw this.unexpected();
    }
  }

  private unexpected(): AwkSyntaxError {
    const { token } = this;
    if (token.kind === "end") {
      return new AwkSyntaxError(token.line, "missing } near end of file");
    }
    return new AwkSyntaxError(token.line, `syntax error at or near ${describe(token)}`);
  }

  private name(): string {
    const { token } = this;
    if (token.kind !== "name") {
      throw this.unexpected();
    }
    this.index++;
    return token.name;
  }

  /** Remembers that the global `name` is used as `kind`; one name cannot be both. */
  private use(name: string, kind: "variable" | "array"): void {
    if (this.parameters.includes(name)) {
      return;
    }
    const known = this.kinds.get(name);
    if (known !== undefined && known !== kind) {
      const line = this.tokens[this.index - 1]?.line ?? 1;
      throw new AwkSyntaxError(line, `illegal reference to ${known} ${name}`);
    }
    this.kinds.set(name, kind);
  }

  private arrayName(): string {
    const name = this.name();
    this.use(name, "array");
    return name;
  }

  private skipNewlines(): void {
    while (this.token.kind === "newline") {
      this.index++;
    }
  }

  private skipSeparators(): void {
    while (this.token.kind === "newline" || this.at(";")) {
      this.index++;
    }
  }

  /** Runs `parse` one level deeper. */
  private nested<Result>(parse: () => Result): Result {
    this.depth++;
    if (this.depth > MAX_DEPTH) {
      throw new AwkTooComplex();
    }
    const result = parse();
    this.depth--;
    return result;
  }

  private functionDefinition(): void {
    const { token } = this;
    if (token.kind !== "name" && token.kind !== "function-name") {
      throw this.unexpected();
    }
    this.index++;
    this.expect("(");
    const parameters: string[] = [];
    while (!this.at(")")) {
      this.skipNewlines();
      parameters.push(this.name());
      if (!this.take(",")) {
        break;
      }
    }
    this.expect(")");
    this.skipNewlines();
    this.scope = "function";
    this.parameters = parameters;
    this.functions.set(token.name, { parameters, body: this.block() });
    this.scope = "main";
    this.parameters = [];
  }

  private rule(): AwkRule {
    if (this.at("{")) {
      return { pattern: { kind: "always" }, action: this.block() };
    }
    const from = this.expression();
    let pattern: AwkPattern = { kind: "expression", expression: from };
    if (this.take(",")) {
      this.skipNewlines();
      pattern = { kind: "range", from, to: this.expression() };
    }
    if (this.at("{")) {
      return { pattern, action: this.block() };
    }
    if (this.token.kind !== "newline" && !this.at(";")) {
      throw this.unexpected();
    }
    return { pattern, action: undefined };
  }

  // Statements.

  private block(): AwkStatement {
    this.expect("{");
    const statements: AwkStatement[] = [];
    this.skipSeparators();
    while (!this.take("}")) {
      statements.push(this.statement());
      this.skipSeparators();
    }
    return { kind: "block", statements };
  }

  private statement(): AwkStatement {
    return this.nested(() => this.anyStatement());
  }

  private anyStatement(): AwkStatement {
    if (this.at("{")) {
      return this.block();
    }
    if (this.take(";")) {
      return { kind: "block", statements: [] };
    }
    if (this.take("if")) {
      const condition = this.condition();
      const yes = this.body();
      const before = this.index;
      this.skipSeparators();
      if (this.take("else")) {
        return { kind: "if", condition, yes, no: this.body() };
      }
      this.index = before;
      return { kind: "if", condition, yes, no: undefined };
    }
    if (this.take("while")) {
      const condition = this.condition();
      return { kind: "while", condition, body: this.loopBody() };
    }
    if (this.take("do")) {
      const body = this.loopBody();
      this.skipSeparators();
      this.expect("while");
      const condition = this.condition();
      this.endOfStatement();
      return { kind: "do", condition, body };
    }
    if (this.take("for")) {
      return this.loop();
    }
    const statement = this.simpleStatement();
    this.endOfStatement();
    return statement;
  }

  /** The statement that belongs to `if`, `else` or a loop; it may stand on the next line. */
  private body(): AwkStatement {
    this.skipNewlines();
    return this.statement();
  }

  private loopBody(): AwkStatement {
    this.loops++;
    const body = this.body();
    this.loops--;
    return body;
  }

  private condition(): AwkExpression {
    this.expect("(");
    const condition = this.expression();
    this.expect(")");
    return condition;
  }

  private endOfStatement(): void {
    if (this.token.kind === "newline" || this.at(";")) {
      this.index++;
    } else if (!this.at("}")) {
      throw this.unexpected();
    }
  }

  private loop(): AwkStatement {
    this.expect("(");
    const [variable, word, array, close] = this.tokens.slice(this.index, this.index + 4);
    if (
      variable?.kind === "name" &&
      word?.kind === "symbol" &&
      word.symbol === "in" &&
      array?.kind === "name" &&
      close?.kind === "symbol" &&
      close.symbol === ")"
    ) {
      this.index += 4;
      this.use(variable.name, "variable");
      this.use(array.name, "array");
      return { kind: "for-in", variable: variable.name, array: array.name, body: this.loopBody() };
    }
    const start = this.at(";") ? undefined : this.simpleStatement();
    this.expect(";");
    this.skipNewlines();
    const condition = this.at(";") ? undefined : this.expression();
    this.expect(";");
    this.skipNewlines();
    const step = this.at(")") ? undefined : this.simpleStatement();
    this.expect(")");
    return { kind: "for", start, condition, step, body: this.loopBody() };
  }

  private simpleStatement(): AwkStatement {
    const { token } = this;
    if (token.kind === "symbol") {
      switch (token.symbol) {
        case "print":
        case "printf":
          this.index++;
          return this.print(token.symbol === "printf");
        case "break":
        case "continue":
          if (this.loops === 0) {
            throw new AwkSyntaxError(token.line, `${token.symbol} statement outside of loop`);
          }
          this.index++;
          return { kind: token.symbol };
        case "next":
        case "nextfile":
          if (this.scope !== "main") {
            throw new AwkSyntaxError(token.line, `improper use of ${token.symbol}`);
          }
          this.index++;
          return { kind: token.symbol };
        case "exit":
        case "return": {
          if (token.symbol === "return" && this.scope !== "function") {
            throw new AwkSyntaxError(token.line, "return outside function body");
          }
          this.index++;
          const value = this.atEndOfStatement() ? undefined : this.expression();
          return { kind: token.symbol, value };
        }
        case "delete": {
          this.index++;
          const array = this.arrayName();
          const keys = this.take("[") ? this.expressions("]") : undefined;
          return { kind: "delete", array, keys };
        }
        default:
          break;
      }
    }
    return { kind: "expression", expression: this.expression() };
  }

  private atEndOfStatement(): boolean {
    return this.token.kind === "newline" || this.at(";") || this.at("}");
  }

  private atEndOfPrint(): boolean {
    return this.atEndOfStatement() || this.at(">") || this.at(">>") || this.at("|");
  }

  private print(formatted: boolean): AwkStatement {
    const outer = this.redirects;
    this.redirects = true;
    const args = this.printArguments();
    if (formatted && args.length === 0) {
      throw this.unexpected();
    }
    let redirection: AwkRedirection | undefined;
    for (const kind of [">", ">>", "|"] as const) {
      if (redirection === undefined && this.take(kind)) {
        redirection = { kind, target: this.concatenation() };
      }
    }
    this.redirects = outer;
    return { kind: "print", formatted, args, redirection };
  }

  private printArguments(): AwkExpression[] {
    if (this.atEndOfPrint()) {
      return [];
    }
    const start = this.index;
    if (this.take("(")) {
      // `print (a, b)` has a list in parentheses, `print (a)(b)` and `print (a, b) in c` do not.
      const args = this.expressions(")");
      if (this.atEndOfPrint()) {
        return args;
      }
      this.index = start;
    }
    const args = [this.expression()];
    while (this.take(",")) {
      this.skipNewlines();
      args.push(this.expression());
    }
    return args;
  }

  // Expressions, from the loosest operator to the tightest one.

  /** Expressions with commas between them up to `close`, where `>` compares again. */
  private expressions(close: string): AwkExpression[] {
    const outer = this.redirects;
    this.redirects = false;
    const list: AwkExpression[] = [];
    this.skipNewlines();
    if (!this.at(close)) {
      do {
        this.skipNewlines();
        list.push(this.expression());
        this.skipNewlines();
      } while (this.take(","));
    }
    this.expect(close);
    this.redirects = outer;
    return list;
  }

  private expression(): AwkExpression {
    return this.nested(() => {
      const condition = this.or();
      if (!this.take("?")) {
        return condition;
      }
      this.skipNewlines();
      const yes = this.expression();
      this.skipNewlines();
      this.expect(":");
      this.skipNewlines();
      return { kind: "conditional", condition, yes, no: this.expression() };
    });
  }

  /** A chain of operators that group from the left; long ones count as nesting. */
  private chain(
    operand: () => AwkExpression,
    next: (left: AwkExpression) => AwkExpression | undefined,
  ): AwkExpression {
    let left = operand();
    let count = 0;
    for (let more = next(left); more !== undefined; more = next(left)) {
      left = more;
      count++;
      if (count > MAX_DEPTH) {
        throw new AwkTooComplex();
      }
    }
    return left;
  }

  private or(): AwkExpression {
    return this.logical("||", () => this.logical("&&", () => this.membership()));
  }

  private logical(operator: "&&" | "||", operand: () => AwkExpression): AwkExpression {
    return this.chain(operand, (left) => {
      if (!this.take(operator)) {
        return undefined;
      }
      this.skipNewlines();
      return { kind: "logical", operator, left, right: operand() };
    });
  }

  private membership(): AwkExpression {
    return this.chain(
      () => this.matching(),
      (left) =>
        this.take("in") ? { kind: "in", keys: [left], array: this.arrayName() } : undefined,
    );
  }

  private matching(): AwkExpression {
    return this.chain(
      () => this.comparison(),
      (text) => {
        const negated = this.at("!~");
        if (!this.take("~") && !this.take("!~")) {
          return undefined;
        }
        return { kind: "match", negated, text, pattern: this.comparison() };
      },
    );
  }

  private comparison(): AwkExpression {
    return this.chain(
      () => this.concatenation(),
      (left) => {
        const { token } = this;
        if (token.kind !== "symbol" || !isComparison(token.symbol)) {
          return undefined;
        }
        if (token.symbol === ">" && this.redirects) {
          return undefined;
        }
        this.index++;
        return {
          kind: "comparison",
          operator: token.symbol,
          left,
          right: this.concatenation(),
        };
      },
    );
  }

  private concatenation(): AwkExpression {
    return this.chain(
      () => this.additive(),
      (left) => {
        if (this.at("|")) {
          const after = this.tokens[this.index + 1];
          if (after?.kind !== "symbol" || after.symbol !== "getline") {
            return undefined;
          }
          this.index += 2;
          if (this.atTarget()) {
            this.primary(false);
          }
          return { kind: "command-getline" };
        }
        return this.startsValue()
          ? { kind: "concatenation", left, right: this.additive() }
          : undefined;
      },
    );
  }

  /** Whether a value starts here that joins the one before it; a sign would calculate instead. */
  private startsValue(): boolean {
    const { token } = this;
    switch (token.kind) {
      case "number":
      case "string":
      case "regex":
      case "name":
      case "function-name":
      case "builtin":
        return true;
      case "symbol":
        return ["$", "!", "(", "-", "+", "++", "--"].includes(token.symbol);
      case "newline":
      case "end":
        return false;
    }
  }

  private additive(): AwkExpression {
    return this.arithmetic(["+", "-"], () => this.arithmetic(["*", "/", "%"], () => this.unary()));
  }

  private arithmetic(
    operators: readonly ArithmeticOperator[],
    operand: () => AwkExpression,
  ): AwkExpression {
    return this.chain(operand, (left) => {
      const operator = operators.find((candidate) => this.take(candidate));
      return operator === undefined
        ? undefined
        : { kind: "arithmetic", operator, left, right: operand() };
    });
  }

  private unary(): AwkExpression {
    for (const operator of ["!", "-", "+"] as const) {
      if (this.take(operator)) {
        return this.nested(() => ({ kind: "unary", operator, value: this.unary() }));
      }
    }
    return this.power();
  }

  private power(): AwkExpression {
    const base = this.primary(true);
    if (!this.take("^")) {
      return base;
    }
    // The power groups from the right and takes a sign in its exponent: `2^-1`.
    const exponent = this.nested(() => this.unary());
    return { kind: "arithmetic", operator: "^", left: base, right: exponent };
  }

  private atTarget(): boolean {
    return this.token.kind === "name" || this.at("$");
  }

  /** A value without operators; with `assigns`, also an assignment to a variable. */
  private primary(assigns: boolean): AwkExpression {
    for (const [symbol, by] of [
      ["++", 1],
      ["--", -1],
    ] as const) {
      if (this.take(symbol)) {
        const target = this.target();
        this.assigned(target);
        return { kind: "step", target, by, prefix: true };
      }
    }
    if (this.atTarget()) {
      const target = this.target();
      return assigns ? this.afterTarget(target) : target;
    }
    const { token } = this;
    this.index++;
    switch (token.kind) {
      case "number":
        return { kind: "number", value: token.value };
      case "string":
        return { kind: "string", value: token.value };
      case "regex":
        this.regexes.push({ source: token.source, line: token.line });
        return { kind: "regex", source: token.source };
      case "function-name":
        this.calls.push({ name: token.name, line: token.line });
        this.expect("(");
        return { kind: "call", name: token.name, args: this.expressions(")") };
      case "builtin":
        return this.builtin(token.name, token.line);
      case "symbol":
        if (token.symbol === "(") {
          return this.grouping();
        }
        if (token.symbol === "getline") {
          return this.getline();
        }
        break;
      case "name":
      case "newline":
      case "end":
        break;
    }
    this.index--;
    throw this.unexpected();
  }

  /** A variable, an element of an array or a field. */
  private target(): AwkTarget {
    if (this.take("$")) {
      const index = this.nested(() =>
        this.at("-") || this.at("+") || this.at("!") ? this.unary() : this.primary(false),
      );
      return { kind: "field", index };
    }
    const name = this.name();
    if (!this.take("[")) {
      return { kind: "variable", name };
    }
    this.use(name, "array");
    return { kind: "element", array: name, keys: this.expressions("]") };
  }

  /** Remembers a variable that gets a value. */
  private assigned(target: AwkTarget): void {
    if (target.kind === "variable") {
      this.use(target.name, "variable");
    }
  }

  /** `x++`, `x--` and assignments after a target. */
  private afterTarget(target: AwkTarget): AwkExpression {
    for (const [symbol, by] of [
      ["++", 1],
      ["--", -1],
    ] as const) {
      if (this.take(symbol)) {
        this.assigned(target);
        return { kind: "step", target, by, prefix: false };
      }
    }
    const { token } = this;
    if (token.kind !== "symbol" || !ASSIGNMENTS.has(token.symbol)) {
      return target;
    }
    this.index++;
    this.assigned(target);
    this.skipNewlines();
    return {
      kind: "assign",
      target,
      operator: ASSIGNMENTS.get(token.symbol),
      value: this.expression(),
    };
  }

  /** `(value)` or `(i, j) in array`, after the opening parenthesis. */
  private grouping(): AwkExpression {
    const list = this.expressions(")");
    const [only] = list;
    if (list.length === 1 && only !== undefined) {
      // A pattern in parentheses is a value: whether the record matches.
      return only;
    }
    if (list.length === 0 || !this.take("in")) {
      throw this.unexpected();
    }
    return { kind: "in", keys: list, array: this.arrayName() };
  }

  private builtin(name: BuiltinFunction, line: number): AwkExpression {
    if (name === "length" && !this.at("(")) {
      return { kind: "builtin", name, args: [] };
    }
    this.expect("(");
    const args = this.expressions(")");
    const [least, most] = ARGUMENT_COUNTS[name];
    if (args.length < least || args.length > most) {
      throw new AwkSyntaxError(line, `wrong number of arguments in call to ${name}`);
    }
    const third = args[2];
    if ((name === "sub" || name === "gsub") && third !== undefined && !isTarget(third)) {
      throw this.unexpected();
    }
    const [, second] = args;
    if (name === "split") {
      if (second?.kind !== "variable") {
        throw this.unexpected();
      }
      this.use(second.name, "array");
    }
    return { kind: "builtin", name, args };
  }

  /** `getline`, `getline x`, `getline < file` and `getline x < file`. */
  private getline(): AwkExpression {
    const target = this.atTarget() ? this.target() : undefined;
    if (target !== undefined) {
      this.assigned(target);
    }
    const file = this.take("<") ? this.primary(false) : undefined;
    return { kind: "getline", target, file };
  }
}

/** Whether a value can be stored in `expression`. */
export function isTarget(expression: AwkExpression): expression is AwkTarget {
  return ["variable", "element", "field"].includes(expression.kind);
}

function isComparison(symbol: string): symbol is ComparisonOperator {
  return ["<", "<=", "==", "!=", ">", ">="].includes(symbol);
}

/** How mawk names a token in "syntax error at or near". */
function describe(token: AwkToken): string {
  switch (token.kind) {
    case "number":
      return token.text;
    case "string":
      return `"${token.value}"`;
    case "regex":
      return `/${token.source}/`;
    case "name":
    case "function-name":
    case "builtin":
      return token.name;
    case "symbol":
      return token.symbol;
    case "newline":
      return "end of line";
    case "end":
      return "end of file";
  }
}
