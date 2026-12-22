// The language of `bc`: reads a program line by line into trees, following the grammar of GNU
// bc 1.07. Every operation knows its address in the bytecode that the real bc would make,
// because runtime errors name it (`adr=3`); the addresses are exact for plain expressions.

export type BcBinary = "+" | "-" | "*" | "/" | "%" | "^";
export type BcRelation = "==" | "!=" | "<" | "<=" | ">" | ">=";

/** What can be assigned to. */
export type BcTarget =
  | { readonly kind: "variable"; readonly name: string }
  | { readonly kind: "special"; readonly name: "scale" | "ibase" | "obase" | "last" }
  | { readonly kind: "element"; readonly name: string; readonly index: BcExpression };

export type BcArgument = BcExpression | { readonly kind: "array"; readonly name: string };

export type BcExpression =
  | { readonly kind: "number"; readonly text: string }
  | BcTarget
  | {
      readonly kind: "binary";
      readonly operator: BcBinary;
      readonly left: BcExpression;
      readonly right: BcExpression;
      readonly address: number;
    }
  | {
      readonly kind: "relation";
      readonly operator: BcRelation;
      readonly left: BcExpression;
      readonly right: BcExpression;
    }
  | {
      readonly kind: "logic";
      readonly operator: "&&" | "||";
      readonly left: BcExpression;
      readonly right: BcExpression;
    }
  | { readonly kind: "not" | "negative" | "group"; readonly operand: BcExpression }
  | {
      readonly kind: "assign";
      readonly target: BcTarget;
      readonly operator: BcBinary | undefined;
      readonly value: BcExpression;
      readonly address: number;
    }
  | {
      readonly kind: "step";
      readonly target: BcTarget;
      readonly amount: 1 | -1;
      /** Whether the value is the one before the step (`a++`). */
      readonly isPostfix: boolean;
      readonly address: number;
    }
  | {
      readonly kind: "call";
      readonly name: string;
      readonly args: readonly BcArgument[];
      readonly address: number;
    }
  | {
      readonly kind: "builtin";
      readonly name: "length" | "sqrt" | "scale";
      readonly operand: BcExpression;
      readonly address: number;
    };

export type BcStatement =
  | { readonly kind: "expression"; readonly value: BcExpression }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "print"; readonly items: readonly (string | BcExpression)[] }
  | { readonly kind: "block"; readonly body: readonly BcStatement[] }
  | {
      readonly kind: "if";
      readonly condition: BcExpression;
      readonly body: BcStatement;
      readonly otherwise: BcStatement | undefined;
    }
  | {
      /** `while` and `for`. */
      readonly kind: "loop";
      readonly start: BcExpression | undefined;
      readonly condition: BcExpression | undefined;
      readonly step: BcExpression | undefined;
      readonly body: BcStatement;
    }
  | { readonly kind: "break" | "continue" | "halt" }
  | { readonly kind: "return"; readonly value: BcExpression | undefined };

export interface BcParameter {
  readonly name: string;
  readonly isArray: boolean;
}

export interface BcFunction {
  readonly name: string;
  readonly isVoid: boolean;
  readonly parameters: readonly BcParameter[];
  readonly locals: readonly BcParameter[];
  readonly body: readonly BcStatement[];
}

/** What `BcParser.next` reads: one line, one function, or a sign that the program ends. */
export type BcItem =
  | { readonly kind: "line"; readonly statements: readonly BcStatement[] }
  | { readonly kind: "function"; readonly definition: BcFunction }
  /** Messages for standard error, for example a syntax error. */
  | { readonly kind: "error"; readonly messages: readonly string[] }
  /** A part of the language that the game does not simulate. */
  | { readonly kind: "not-simulated"; readonly name: string }
  | { readonly kind: "quit" }
  | { readonly kind: "end" };

const KEYWORDS: ReadonlySet<string> = new Set([
  "auto",
  "break",
  "continue",
  "define",
  "else",
  "for",
  "halt",
  "ibase",
  "if",
  "last",
  "length",
  "limits",
  "obase",
  "print",
  "quit",
  "random",
  "read",
  "return",
  "scale",
  "sqrt",
  "void",
  "warranty",
  "while",
]);

const NOT_SIMULATED: ReadonlySet<string> = new Set(["limits", "random", "read", "warranty"]);

/** Deeper programs would exhaust the interpreter's own stack. */
const MAX_NESTING = 200;

interface Token {
  readonly kind: "number" | "name" | "keyword" | "string" | "operator" | "newline" | "end";
  readonly text: string;
}

class SyntaxProblem extends Error {}
class QuitProgram extends Error {}
class NotSimulated extends Error {}

const OPERATORS = /^(?:\+\+|--|&&|\|\||[-+*/%^]=|==|!=|<=|>=|[-+*/%^=<>!(){}[\],;&])/u;

export class BcParser {
  private position = 0;
  private line = 1;
  private token: Token = { kind: "newline", text: "\n" };
  private messages: string[] = [];
  /** The next address of the bytecode of the current line or function. */
  private address = 0;
  private nesting = 0;

  /** `name` is the file's name in messages; `(standard_in)` for standard input. */
  constructor(
    private readonly source: string,
    private readonly name: string,
  ) {}

  /** Reads the next line or function. */
  next(): BcItem {
    this.address = 0;
    this.nesting = 0;
    try {
      this.advance();
      if (this.token.kind === "end") {
        return this.messages.length > 0 ? this.takeMessages() : { kind: "end" };
      }
      if (this.isKeyword("define")) {
        return { kind: "function", definition: this.definition() };
      }
      const statements = this.statementList();
      if (this.token.kind !== "newline") {
        throw new SyntaxProblem();
      }
      return this.messages.length > 0 ? this.takeMessages() : { kind: "line", statements };
    } catch (problem) {
      if (problem instanceof QuitProgram) {
        return { kind: "quit" };
      }
      if (problem instanceof NotSimulated) {
        return { kind: "not-simulated", name: problem.message };
      }
      if (!(problem instanceof SyntaxProblem)) {
        throw problem;
      }
      this.complain("syntax error");
      while (this.token.kind !== "newline" && this.token.kind !== "end") {
        this.advance();
      }
      return this.takeMessages();
    }
  }

  private takeMessages(): BcItem {
    const { messages } = this;
    this.messages = [];
    return { kind: "error", messages };
  }

  private complain(message: string): void {
    this.messages.push(`${this.name} ${String(this.line)}: ${message}`);
  }

  private take(pattern: RegExp): string | undefined {
    const [text] = pattern.exec(this.source.slice(this.position, this.position + 4096)) ?? [];
    this.position += text?.length ?? 0;
    return text;
  }

  /** Reads the next token. */
  private advance(): void {
    this.token = this.scan();
  }

  private scan(): Token {
    for (;;) {
      if (this.position >= this.source.length) {
        return { kind: "end", text: "" };
      }
      if (this.source.startsWith("/*", this.position)) {
        const end = this.source.indexOf("*/", this.position + 2);
        const stop = end === -1 ? this.source.length : end + 2;
        this.line += this.source.slice(this.position, stop).split("\n").length - 1;
        this.position = stop;
        continue;
      }
      if (this.take(/^\\\n/u) !== undefined) {
        this.line++;
        continue;
      }
      if (this.take(/^(?:[ \t\r\f]+|#[^\n]*)/u) !== undefined) {
        continue;
      }
      const character = this.source.charAt(this.position);
      if (character === "\n") {
        this.position++;
        this.line++;
        return { kind: "newline", text: "\n" };
      }
      if (character === '"') {
        const end = this.source.indexOf('"', this.position + 1);
        if (end !== -1) {
          const text = this.source.slice(this.position + 1, end);
          this.position = end + 1;
          this.line += text.split("\n").length - 1;
          return { kind: "string", text };
        }
      }
      const number = this.take(
        /^(?:[0-9A-F](?:[0-9A-F]|\\\n)*(?:\.(?:[0-9A-F]|\\\n)*)?|\.[0-9A-F](?:[0-9A-F]|\\\n)*)/u,
      );
      if (number !== undefined) {
        this.line += number.split("\n").length - 1;
        return { kind: "number", text: number.replaceAll("\\\n", "") };
      }
      if (character === ".") {
        this.position++;
        return { kind: "keyword", text: "last" };
      }
      const name = this.take(/^[a-z][a-z0-9_]*/u);
      if (name !== undefined) {
        return { kind: KEYWORDS.has(name) ? "keyword" : "name", text: name };
      }
      const operator = this.take(OPERATORS);
      if (operator !== undefined) {
        return { kind: "operator", text: operator };
      }
      this.position +=
        Array.from(this.source.slice(this.position, this.position + 2))[0]?.length ?? 1;
      this.complain(`illegal character: ${character}`);
    }
  }

  private isOperator(...texts: readonly string[]): boolean {
    return this.token.kind === "operator" && texts.includes(this.token.text);
  }

  private isKeyword(text: string): boolean {
    return this.token.kind === "keyword" && this.token.text === text;
  }

  private accept(text: string): boolean {
    const isNext = this.isOperator(text) || this.isKeyword(text);
    if (isNext) {
      this.advance();
    }
    return isNext;
  }

  private expect(text: string): void {
    if (!this.accept(text)) {
      throw new SyntaxProblem();
    }
  }

  private skipNewlines(): void {
    while (this.token.kind === "newline") {
      this.advance();
    }
  }

  private identifier(): string {
    const { kind, text } = this.token;
    if (kind !== "name") {
      throw new SyntaxProblem();
    }
    this.advance();
    return text;
  }

  /** Counts the size of an instruction and returns the address after it. */
  private emit(size: number): number {
    this.address += size;
    return this.address;
  }

  /** Statements between `;` until the end of the line or a `}`. */
  private statementList(): BcStatement[] {
    const statements: BcStatement[] = [];
    for (;;) {
      if (
        !this.isOperator(";", "}") &&
        this.token.kind !== "newline" &&
        this.token.kind !== "end"
      ) {
        statements.push(this.statement());
      }
      if (!this.accept(";")) {
        return statements;
      }
    }
  }

  /** The statements of a block or function, over several lines, with the closing brace. */
  private block(): BcStatement[] {
    const statements: BcStatement[] = [];
    for (;;) {
      statements.push(...this.statementList());
      if (this.isOperator("}")) {
        return statements;
      }
      if (this.token.kind !== "newline") {
        throw new SyntaxProblem();
      }
      this.advance();
    }
  }

  private nested<Result>(read: () => Result): Result {
    this.nesting++;
    if (this.nesting > MAX_NESTING) {
      throw new NotSimulated("nesting");
    }
    const result = read();
    this.nesting--;
    return result;
  }

  private statement(): BcStatement {
    return this.nested(() => this.readStatement());
  }

  private readStatement(): BcStatement {
    const { kind, text } = this.token;
    if (kind === "string") {
      this.advance();
      this.emit(text.length + 2);
      return { kind: "text", text };
    }
    if (this.accept("{")) {
      const body = this.block();
      this.expect("}");
      return { kind: "block", body };
    }
    if (kind === "keyword") {
      switch (text) {
        case "quit":
          throw new QuitProgram();
        case "break":
        case "continue":
        case "halt":
          this.advance();
          this.emit(text === "halt" ? 1 : 3);
          return { kind: text };
        case "return":
          this.advance();
          return { kind: "return", value: this.startsExpression() ? this.expression() : undefined };
        case "print":
          this.advance();
          return { kind: "print", items: this.printItems() };
        case "if":
          return this.ifStatement();
        case "while": {
          this.advance();
          this.expect("(");
          const condition = this.expression();
          this.expect(")");
          this.emit(3);
          return this.loop(undefined, condition, undefined);
        }
        case "for":
          return this.forStatement();
        default:
          break;
      }
    }
    const value = this.expression();
    this.emit(1);
    return { kind: "expression", value };
  }

  private printItems(): (string | BcExpression)[] {
    const items: (string | BcExpression)[] = [];
    do {
      if (this.token.kind === "string") {
        items.push(this.token.text);
        this.emit(this.token.text.length + 2);
        this.advance();
      } else {
        items.push(this.expression());
        this.emit(1);
      }
    } while (this.accept(","));
    return items;
  }

  private ifStatement(): BcStatement {
    this.advance();
    this.expect("(");
    const condition = this.expression();
    this.expect(")");
    this.emit(3);
    this.skipNewlines();
    const body = this.statement();
    const otherwise = this.accept("else") ? (this.skipNewlines(), this.statement()) : undefined;
    return { kind: "if", condition, body, otherwise };
  }

  private forStatement(): BcStatement {
    this.advance();
    this.expect("(");
    const start = this.isOperator(";") ? undefined : this.expression();
    this.expect(";");
    const condition = this.isOperator(";") ? undefined : this.expression();
    this.expect(";");
    const step = this.isOperator(")") ? undefined : this.expression();
    this.expect(")");
    this.emit(9);
    return this.loop(start, condition, step);
  }

  private loop(
    start: BcExpression | undefined,
    condition: BcExpression | undefined,
    step: BcExpression | undefined,
  ): BcStatement {
    this.skipNewlines();
    return { kind: "loop", start, condition, step, body: this.statement() };
  }

  /** `define f(a, b[]) { auto c; ... }`; ends at the brace, so more can follow on the line. */
  private definition(): BcFunction {
    this.advance();
    const isVoid = this.accept("void");
    const name = this.identifier();
    this.expect("(");
    const parameters = this.isOperator(")") ? [] : this.parameters();
    this.expect(")");
    this.skipNewlines();
    this.expect("{");
    this.skipNewlines();
    let locals: readonly BcParameter[] = [];
    if (this.accept("auto")) {
      locals = this.parameters();
      if (!this.isOperator(";") && this.token.kind !== "newline") {
        throw new SyntaxProblem();
      }
      this.advance();
    }
    const body = this.block();
    return { name, isVoid, parameters, locals, body };
  }

  private parameters(): BcParameter[] {
    const parameters: BcParameter[] = [];
    do {
      if (this.isOperator("*", "&")) {
        throw new NotSimulated("*");
      }
      const name = this.identifier();
      const isArray = this.accept("[");
      if (isArray) {
        this.expect("]");
      }
      parameters.push({ name, isArray });
    } while (this.accept(","));
    return parameters;
  }

  private startsExpression(): boolean {
    const { kind } = this.token;
    return (
      kind === "number" ||
      kind === "name" ||
      this.isOperator("(", "-", "!", "++", "--") ||
      ["scale", "ibase", "obase", "last", "length", "sqrt"].some((text) => this.isKeyword(text))
    );
  }

  private expression(): BcExpression {
    return this.nested(() => this.logic("||"));
  }

  /** `||` and below it `&&`. */
  private logic(operator: "||" | "&&"): BcExpression {
    const operand = (): BcExpression => (operator === "||" ? this.logic("&&") : this.not());
    let left = operand();
    while (this.accept(operator)) {
      this.emit(8);
      left = { kind: "logic", operator, left, right: operand() };
    }
    return left;
  }

  private not(): BcExpression {
    if (!this.accept("!")) {
      return this.relation();
    }
    const operand = this.nested(() => this.not());
    this.emit(1);
    return { kind: "not", operand };
  }

  private relation(): BcExpression {
    let left = this.sum();
    for (;;) {
      const operator = (["==", "!=", "<", "<=", ">", ">="] as const).find((text) =>
        this.isOperator(text),
      );
      if (operator === undefined) {
        return left;
      }
      this.advance();
      const right = this.sum();
      this.emit(1);
      left = { kind: "relation", operator, left, right };
    }
  }

  private sum(): BcExpression {
    return this.chain(["+", "-"], () => this.product());
  }

  private product(): BcExpression {
    return this.chain(["*", "/", "%"], () => this.power());
  }

  private chain(operators: readonly BcBinary[], operand: () => BcExpression): BcExpression {
    let left = operand();
    for (;;) {
      const operator = operators.find((text) => this.isOperator(text));
      if (operator === undefined) {
        return left;
      }
      this.advance();
      const right = operand();
      left = { kind: "binary", operator, left, right, address: this.emit(1) };
    }
  }

  /** `^` groups from the right, and the minus sign binds more tightly: `-2^2` is 4. */
  private power(): BcExpression {
    const left = this.negative();
    if (!this.accept("^")) {
      return left;
    }
    const right = this.nested(() => this.power());
    return { kind: "binary", operator: "^", left, right, address: this.emit(1) };
  }

  private negative(): BcExpression {
    if (!this.accept("-")) {
      return this.primary();
    }
    const operand = this.nested(() => this.negative());
    this.emit(1);
    return { kind: "negative", operand };
  }

  private primary(): BcExpression {
    const { kind, text } = this.token;
    if (kind === "number") {
      this.advance();
      this.emit(text === "0" || text === "1" ? 1 : text.length + 2);
      return { kind: "number", text };
    }
    if (this.accept("(")) {
      const operand = this.expression();
      this.expect(")");
      return { kind: "group", operand };
    }
    for (const amount of [1, -1] as const) {
      if (this.accept(amount === 1 ? "++" : "--")) {
        const target = this.target();
        return { kind: "step", target, amount, isPostfix: false, address: this.emit(3) };
      }
    }
    if (kind === "keyword") {
      if (NOT_SIMULATED.has(text)) {
        throw new NotSimulated(text);
      }
      if (text === "length" || text === "sqrt" || text === "scale") {
        this.advance();
        if (text !== "scale" || this.isOperator("(")) {
          this.expect("(");
          const operand = this.expression();
          this.expect(")");
          return { kind: "builtin", name: text, operand, address: this.emit(2) };
        }
        return this.afterTarget({ kind: "special", name: "scale" });
      }
      return this.afterTarget(this.target());
    }
    const name = this.identifier();
    if (this.accept("(")) {
      const args: BcArgument[] = [];
      if (!this.isOperator(")")) {
        do {
          args.push(this.argument());
        } while (this.accept(","));
      }
      this.expect(")");
      return { kind: "call", name, args, address: this.emit(3 + args.length) };
    }
    return this.afterTarget(this.element(name));
  }

  /** An argument of a call: an expression or a whole array, `a[]`. */
  private argument(): BcArgument {
    const [array] = /^[ \t]*\[[ \t]*\]/u.exec(this.source.slice(this.position)) ?? [];
    if (this.token.kind === "name" && array !== undefined) {
      const name = this.identifier();
      this.expect("[");
      this.expect("]");
      return { kind: "array", name };
    }
    return this.expression();
  }

  private element(name: string): BcTarget {
    if (!this.accept("[")) {
      return { kind: "variable", name };
    }
    const index = this.expression();
    this.expect("]");
    return { kind: "element", name, index };
  }

  private target(): BcTarget {
    const { kind, text } = this.token;
    if (
      kind === "keyword" &&
      (text === "scale" || text === "ibase" || text === "obase" || text === "last")
    ) {
      this.advance();
      return { kind: "special", name: text };
    }
    return this.element(this.identifier());
  }

  /** A value to read, or the assignment or step that follows it. */
  private afterTarget(target: BcTarget): BcExpression {
    if (this.accept("=")) {
      const value = this.nested(() => this.sum());
      return { kind: "assign", target, operator: undefined, value, address: this.emit(2) };
    }
    const operator = (["+", "-", "*", "/", "%", "^"] as const).find((text) =>
      this.isOperator(`${text}=`),
    );
    if (operator !== undefined) {
      this.advance();
      this.emit(2);
      const value = this.nested(() => this.sum());
      const address = this.emit(1);
      this.emit(2);
      return { kind: "assign", target, operator, value, address };
    }
    for (const amount of [1, -1] as const) {
      if (this.accept(amount === 1 ? "++" : "--")) {
        return { kind: "step", target, amount, isPostfix: true, address: this.emit(5) };
      }
    }
    this.emit(2);
    return target;
  }
}
