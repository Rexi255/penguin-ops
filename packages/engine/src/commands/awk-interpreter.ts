// Runs a parsed `awk` program like mawk 1.3.4: the actions of BEGIN, then the rules for every
// record of the operands or of standard input, then END. An evaluation costs a step, and the
// steps, the depth of function calls and the length of texts are limited, so no program can hang
// the game. A `for (key in array)` visits the keys in the order in which they were added; mawk's
// own order comes from its hash table and is no rule either.

import type { CommandContext } from "../interpreter";
import { MAX_TEXT_LENGTH } from "../limits";
import { type MatchBudget, matchBudget } from "../regex";
import { environmentOf } from "../session";
import {
  AwkFatal,
  AwkFiles,
  AwkStop,
  COMPLEX_PATTERN,
  type RecordReader,
  searchFor,
  type Separator,
  splitFields,
  TOO_LARGE,
} from "./awk-io";
import {
  type ArithmeticOperator,
  type AwkExpression,
  type AwkFunction,
  type AwkProgram,
  type AwkRule,
  type AwkStatement,
  type AwkTarget,
  type ComparisonOperator,
  isTarget,
} from "./awk-parser";
import { type AwkMatcher, compileAwkRegex, TOO_COMPLEX } from "./awk-regex";
import { type BuiltinFunction, unescapeAwk } from "./awk-tokens";
import {
  type AwkValue,
  compareValues,
  formatAwk,
  InputText,
  isTrue,
  textToNumber,
  toBytes,
  toNumber,
  toText,
} from "./awk-values";
import { daysFromDate, MILLISECONDS_PER_DAY } from "./date-calendar";
import { formatDate } from "./date-format";
import { ENDLESS } from "./head-tail";

/** The evaluations a program may take before the game takes it for an endless loop. */
const STEP_LIMIT = 2_000_000;

/** The deepest nesting of function calls. */
const MAX_CALL_DEPTH = 200;

/** The largest number of a field that the game creates. */
const MAX_FIELD = 100_000;

/** The exit status after an error. */
const TROUBLE = 2;

/** The format of `strftime` without arguments. */
const DATE_FORMAT = "%c";

/** An assignment on the command line: `name=value`. */
export const ASSIGNMENT = /^([A-Za-z_][A-Za-z_0-9]*)=([^]*)$/u;

/** `exit`, `next` and `nextfile` leave every loop and function at once. */
class AwkJump extends Error {
  constructor(readonly to: "exit" | "next" | "nextfile") {
    super(to);
  }
}

/** Where a value or an array lives. A name becomes one or the other when it is first used. */
interface Cell {
  value: AwkValue;
  array: Map<string, AwkValue> | undefined;
  /** The caller's cell behind an argument without a value, which may become an array. */
  readonly origin: Cell | undefined;
}

function newCell(value?: AwkValue, origin?: Cell): Cell {
  return { value, array: undefined, origin };
}

/** How a statement in a loop or a function ended. */
type Signal = "break" | "continue" | "return" | undefined;

export class AwkInterpreter {
  readonly files: AwkFiles;
  private readonly globals = new Map<string, Cell>();
  private locals: ReadonlyMap<string, Cell> | undefined;
  private callDepth = 0;
  private returned: AwkValue;
  private exitStatus = 0;
  private steps = STEP_LIMIT;
  private readonly budget: MatchBudget = matchBudget();
  private readonly regexes = new Map<string, AwkMatcher>();
  /** The rules with two patterns whose range is open. */
  private readonly openRanges = new Set<AwkRule>();

  // The record and its fields, which are split when the program first needs them, with the `FS`
  // that was set when the record was read.
  private record: AwkValue;
  private fields: AwkValue[] | undefined = [];
  private recordIsStale = false;
  private fieldSeparator: Separator = { kind: "space" };
  private paragraphs = false;

  private input: RecordReader | undefined;
  private nextOperand = 1;
  private readOperand = false;
  private atEnd = false;

  constructor(
    private readonly context: CommandContext,
    private readonly program: AwkProgram,
    operands: readonly string[],
  ) {
    this.files = new AwkFiles(context);
    for (const { source, line } of program.regexes) {
      this.matcher(source, line);
    }
    const defaults: readonly (readonly [string, AwkValue])[] = [
      ["NR", 0],
      ["FNR", 0],
      ["FS", " "],
      ["OFS", " "],
      ["ORS", "\n"],
      ["RS", "\n"],
      ["SUBSEP", "\x1c"],
      ["CONVFMT", "%.6g"],
      ["OFMT", "%.6g"],
      ["RSTART", 0],
      ["RLENGTH", -1],
      ["FILENAME", undefined],
      ["ARGC", operands.length + 1],
    ];
    for (const [name, value] of defaults) {
      this.globals.set(name, newCell(value));
    }
    const argv = this.arrayOf(this.cell("ARGV"), "ARGV");
    [context.name, ...operands].forEach((operand, index) => {
      argv.set(String(index), new InputText(toBytes(operand)));
    });
    const environ = this.arrayOf(this.cell("ENVIRON"), "ENVIRON");
    for (const [name, value] of environmentOf(context.session)) {
      environ.set(toBytes(name), new InputText(toBytes(value)));
    }
  }

  /** `name=value` of `-v` or an operand. */
  assignOperand(name: string, value: string): void {
    this.setVariable(name, new InputText(unescapeAwk(toBytes(value))));
  }

  /** Runs the whole program and returns the exit status. */
  run(): number {
    const { begin, rules, end } = this.program;
    try {
      const exited = this.untilExit(() => {
        begin.forEach((action) => this.execute(action));
        if (rules.length > 0 || end.length > 0) {
          this.runRules(rules);
        }
      });
      if (!exited || end.length > 0) {
        this.untilExit(() => {
          end.forEach((action) => this.execute(action));
        });
      }
      this.files.flush();
      return this.exitStatus;
    } catch (failure) {
      if (failure instanceof AwkFatal) {
        this.files.flush();
        this.context.stderr(`${this.context.name}: ${failure.message}\n`);
        return TROUBLE;
      }
      throw failure;
    }
  }

  /** Runs `part`; true if the program called `exit` in it. */
  private untilExit(part: () => void): boolean {
    try {
      part();
      return false;
    } catch (jump) {
      if (jump instanceof AwkJump && jump.to === "exit") {
        return true;
      }
      throw jump;
    }
  }

  private runRules(rules: readonly AwkRule[]): void {
    while (this.nextMainRecord()) {
      try {
        for (const rule of rules) {
          if (this.matches(rule)) {
            if (rule.action === undefined) {
              this.files.print(this.recordText() + this.textOf("ORS"));
            } else {
              this.execute(rule.action);
            }
          }
        }
      } catch (jump) {
        if (!(jump instanceof AwkJump) || jump.to === "exit") {
          throw jump;
        }
        if (jump.to === "nextfile") {
          this.input = undefined;
        }
      }
    }
  }

  private matches(rule: AwkRule): boolean {
    const { pattern } = rule;
    switch (pattern.kind) {
      case "always":
        return true;
      case "expression":
        return this.condition(pattern.expression);
      case "range":
        if (!this.openRanges.has(rule)) {
          if (!this.condition(pattern.from)) {
            return false;
          }
          this.openRanges.add(rule);
        }
        if (this.condition(pattern.to)) {
          this.openRanges.delete(rule);
        }
        return true;
    }
  }

  // Input.

  /** Reads the next record of the operands into `$0`; false at the end. */
  private nextMainRecord(): boolean {
    const record = this.readMain();
    if (record === undefined) {
      return false;
    }
    this.setRecord(new InputText(record));
    return true;
  }

  /** The next record of the operands, which also counts in `NR` and `FNR`. */
  private readMain(): string | undefined {
    for (;;) {
      this.step();
      if (this.input === undefined && !this.openNextOperand()) {
        return undefined;
      }
      const record = this.input?.next(this.separator("RS"), this.budget);
      if (record !== undefined) {
        this.setVariable("NR", this.numberOf("NR") + 1);
        this.setVariable("FNR", this.numberOf("FNR") + 1);
        return record;
      }
      this.input = undefined;
    }
  }

  /** Opens the next file of `ARGV`, or standard input if there is no file; false at the end. */
  private openNextOperand(): boolean {
    if (this.atEnd) {
      return false;
    }
    const argv = this.arrayOf(this.cell("ARGV"), "ARGV");
    while (this.nextOperand < this.numberOf("ARGC")) {
      // Reading the numbers from the variables costs more than an evaluation.
      this.steps -= 10;
      this.step();
      const operand = toText(argv.get(String(this.nextOperand)), "%.6g");
      this.nextOperand++;
      const [, name, value] = ASSIGNMENT.exec(operand) ?? [];
      if (name !== undefined && value !== undefined) {
        this.setVariable(name, new InputText(unescapeAwk(value)));
      } else if (operand !== "") {
        this.readOperand = true;
        this.setVariable("FILENAME", operand);
        this.setVariable("FNR", 0);
        this.input = this.files.mainInput(operand);
        return true;
      }
    }
    this.atEnd = true;
    if (this.readOperand) {
      return false;
    }
    this.input = this.files.mainInput("-");
    return true;
  }

  /** The value of `FS` or `RS` as a separator. */
  private separator(name: "FS" | "RS"): Separator {
    return this.separatorOf(this.textOf(name), name === "FS");
  }

  private separatorOf(text: string, spaceIsSpecial: boolean): Separator {
    if (text === "") {
      return { kind: "empty" };
    }
    if (text.length === 1) {
      return text === " " && spaceIsSpecial
        ? { kind: "space" }
        : { kind: "character", character: text };
    }
    return { kind: "regex", matcher: this.matcher(text) };
  }

  /** The compiled pattern `source`; an error ends awk. */
  private matcher(source: string, line = 1): AwkMatcher {
    const known = this.regexes.get(source);
    if (known !== undefined) {
      return known;
    }
    const compiled = compileAwkRegex(source);
    if (!compiled.ok) {
      if (compiled.error === TOO_COMPLEX) {
        throw new AwkStop(COMPLEX_PATTERN);
      }
      throw new AwkFatal(
        `line ${String(line)}: regular expression compile failed (${compiled.error})\n${source}`,
      );
    }
    this.regexes.set(source, compiled.matcher);
    return compiled.matcher;
  }

  // The record and its fields.

  private setRecord(value: AwkValue): void {
    this.record = value;
    this.fields = undefined;
    this.recordIsStale = false;
    this.fieldSeparator = this.separator("FS");
    this.paragraphs = this.textOf("RS") === "";
  }

  private splitRecord(): AwkValue[] {
    this.fields ??= splitFields(
      toText(this.record, "%.6g"),
      this.fieldSeparator,
      this.paragraphs,
      this.budget,
    ).map((field) => new InputText(field));
    this.steps -= this.fields.length >> 2;
    return this.fields;
  }

  /** `$0`, put together again after a change of a field. */
  private recordValue(): AwkValue {
    if (this.recordIsStale) {
      const format = this.textOf("CONVFMT");
      const text = this.splitRecord()
        .map((field) => toText(field, format))
        .join(this.textOf("OFS"));
      this.record = new InputText(this.limited(text));
      this.recordIsStale = false;
    }
    return this.record;
  }

  private recordText(): string {
    return toText(this.recordValue(), "%.6g");
  }

  private field(index: number): AwkValue {
    if (index === 0) {
      return this.recordValue();
    }
    return this.splitRecord()[index - 1];
  }

  private fieldIndex(expression: AwkExpression): number {
    const index = Math.trunc(toNumber(this.evaluate(expression)));
    if (Number.isNaN(index) || index < 0) {
      throw this.runTimeError(`negative field index $${String(index)}`);
    }
    if (index > MAX_FIELD) {
      throw new AwkStop(TOO_LARGE);
    }
    return index;
  }

  private setField(index: number, value: AwkValue): void {
    if (index === 0) {
      this.setRecord(new InputText(this.text(value)));
      return;
    }
    const fields = this.splitRecord();
    this.resizeFields(Math.max(index, fields.length));
    fields[index - 1] = value;
    this.recordIsStale = true;
  }

  private resizeFields(count: number): void {
    const fields = this.splitRecord();
    this.steps -= Math.abs(count - fields.length);
    while (fields.length < count) {
      fields.push("");
    }
    fields.length = count;
    this.recordIsStale = true;
  }

  // Variables.

  private cell(name: string): Cell {
    const local = this.locals?.get(name);
    if (local !== undefined) {
      return local;
    }
    let cell = this.globals.get(name);
    if (cell === undefined) {
      cell = newCell();
      this.globals.set(name, cell);
    }
    return cell;
  }

  private arrayOf(cell: Cell, name: string): Map<string, AwkValue> {
    if (cell.value !== undefined) {
      throw this.runTimeError(`illegal reference to variable ${name}`);
    }
    cell.array ??= cell.origin === undefined ? new Map() : this.arrayOf(cell.origin, name);
    return cell.array;
  }

  private isNumberOfFields(name: string): boolean {
    return name === "NF" && this.locals?.has(name) !== true;
  }

  private variable(name: string): AwkValue {
    if (this.isNumberOfFields(name)) {
      return this.splitRecord().length;
    }
    const cell = this.cell(name);
    if (cell.array !== undefined || cell.origin?.array !== undefined) {
      throw this.runTimeError(`illegal reference to array ${name}`);
    }
    return cell.value;
  }

  private setVariable(name: string, value: AwkValue): void {
    if (this.isNumberOfFields(name)) {
      const count = Math.trunc(toNumber(value));
      if (!(count >= 0)) {
        throw this.runTimeError("negative value assigned to NF");
      }
      if (count > MAX_FIELD) {
        throw new AwkStop(TOO_LARGE);
      }
      this.resizeFields(count);
      return;
    }
    const cell = this.cell(name);
    if (cell.array !== undefined || cell.origin?.array !== undefined) {
      throw this.runTimeError(`illegal reference to array ${name}`);
    }
    cell.value = value;
  }

  private numberOf(name: string): number {
    return toNumber(this.globals.get(name)?.value);
  }

  private textOf(name: string): string {
    return toText(this.globals.get(name)?.value, "%.6g");
  }

  private store(target: AwkTarget, value: AwkValue): void {
    switch (target.kind) {
      case "variable":
        this.setVariable(target.name, value);
        break;
      case "element":
        this.arrayOf(this.cell(target.array), target.array).set(this.key(target.keys), value);
        break;
      case "field":
        this.setField(this.fieldIndex(target.index), value);
        break;
    }
  }

  private key(keys: readonly AwkExpression[]): string {
    return keys.map((key) => this.text(this.evaluate(key))).join(this.textOf("SUBSEP"));
  }

  // Statements.

  private step(): void {
    this.steps--;
    if (this.steps < 0) {
      throw new AwkStop(ENDLESS.stop);
    }
  }

  private execute(statement: AwkStatement): Signal {
    this.step();
    switch (statement.kind) {
      case "block":
        for (const part of statement.statements) {
          const signal = this.execute(part);
          if (signal !== undefined) {
            return signal;
          }
        }
        return undefined;
      case "expression":
        this.evaluate(statement.expression);
        return undefined;
      case "print":
        this.print(statement);
        return undefined;
      case "if":
        if (this.condition(statement.condition)) {
          return this.execute(statement.yes);
        }
        return statement.no === undefined ? undefined : this.execute(statement.no);
      case "while":
        while (this.condition(statement.condition)) {
          const signal = this.execute(statement.body);
          if (signal === "break") {
            break;
          }
          if (signal === "return") {
            return signal;
          }
        }
        return undefined;
      case "do":
        do {
          const signal = this.execute(statement.body);
          if (signal === "break") {
            break;
          }
          if (signal === "return") {
            return signal;
          }
        } while (this.condition(statement.condition));
        return undefined;
      case "for":
        return this.executeFor(statement);
      case "for-in":
        return this.executeForIn(statement);
      case "delete": {
        const array = this.arrayOf(this.cell(statement.array), statement.array);
        if (statement.keys === undefined) {
          array.clear();
        } else {
          array.delete(this.key(statement.keys));
        }
        return undefined;
      }
      case "exit":
        if (statement.value !== undefined) {
          this.exitStatus = Math.trunc(toNumber(this.evaluate(statement.value))) & 0xff;
        }
        throw new AwkJump("exit");
      case "return":
        this.returned = statement.value === undefined ? undefined : this.evaluate(statement.value);
        return "return";
      case "next":
      case "nextfile":
        throw new AwkJump(statement.kind);
      case "break":
      case "continue":
        return statement.kind;
    }
  }

  private executeFor(statement: Extract<AwkStatement, { kind: "for" }>): Signal {
    if (statement.start !== undefined) {
      this.execute(statement.start);
    }
    while (statement.condition === undefined || this.condition(statement.condition)) {
      const signal = this.execute(statement.body);
      if (signal === "break") {
        break;
      }
      if (signal === "return") {
        return signal;
      }
      if (statement.step !== undefined) {
        this.execute(statement.step);
      }
    }
    return undefined;
  }

  private executeForIn(statement: Extract<AwkStatement, { kind: "for-in" }>): Signal {
    const keys = [...this.arrayOf(this.cell(statement.array), statement.array).keys()];
    this.steps -= keys.length;
    for (const key of keys) {
      this.setVariable(statement.variable, new InputText(key));
      const signal = this.execute(statement.body);
      if (signal === "break") {
        break;
      }
      if (signal === "return") {
        return signal;
      }
    }
    return undefined;
  }

  private print(statement: Extract<AwkStatement, { kind: "print" }>): void {
    const { formatted, args, redirection } = statement;
    let text: string;
    if (formatted) {
      text = this.format(
        "printf",
        args.map((arg) => this.evaluate(arg)),
      );
    } else if (args.length === 0) {
      text = this.recordText() + this.textOf("ORS");
    } else {
      const values = args.map((arg) => this.evaluate(arg));
      const format = this.textOf("OFMT");
      text =
        values.map((value) => toText(value, format)).join(this.textOf("OFS")) + this.textOf("ORS");
    }
    this.steps -= text.length >> 4;
    if (redirection === undefined) {
      this.files.print(text);
      return;
    }
    if (redirection.kind === "|") {
      throw new AwkStop({ key: "option-not-simulated", option: "print | command" });
    }
    const name = this.text(this.evaluate(redirection.target));
    if (name === "") {
      throw new AwkFatal('cannot open "" for output (No such file or directory)');
    }
    this.files.printTo(name, redirection.kind === ">>", text);
  }

  // Expressions.

  private text(value: AwkValue): string {
    return toText(value, typeof value === "number" ? this.textOf("CONVFMT") : "%.6g");
  }

  private limited(text: string): string {
    if (text.length > MAX_TEXT_LENGTH) {
      throw new AwkStop(TOO_LARGE);
    }
    this.steps -= text.length >> 8;
    return text;
  }

  private condition(expression: AwkExpression): boolean {
    return isTrue(this.evaluate(expression));
  }

  private evaluate(expression: AwkExpression): AwkValue {
    this.step();
    switch (expression.kind) {
      case "number":
      case "string":
        return expression.value;
      case "regex":
        return this.isMatch(this.recordText(), expression) ? 1 : 0;
      case "variable":
        return this.variable(expression.name);
      case "element": {
        const array = this.arrayOf(this.cell(expression.array), expression.array);
        const key = this.key(expression.keys);
        if (!array.has(key)) {
          // Even reading an element creates it.
          array.set(key, undefined);
        }
        return array.get(key);
      }
      case "field":
        return this.field(this.fieldIndex(expression.index));
      case "assign": {
        const { target, operator } = expression;
        let value: AwkValue;
        if (operator === undefined) {
          value = this.evaluate(expression.value);
        } else {
          const right = toNumber(this.evaluate(expression.value));
          value = calculate(operator, toNumber(this.evaluate(target)), right);
        }
        this.store(target, value);
        return value;
      }
      case "conditional":
        return this.evaluate(this.condition(expression.condition) ? expression.yes : expression.no);
      case "logical": {
        const left = this.condition(expression.left);
        const decided = expression.operator === "&&" ? !left : left;
        return (decided ? left : this.condition(expression.right)) ? 1 : 0;
      }
      case "arithmetic": {
        const left = toNumber(this.evaluate(expression.left));
        return calculate(expression.operator, left, toNumber(this.evaluate(expression.right)));
      }
      case "comparison": {
        const left = this.evaluate(expression.left);
        const right = this.evaluate(expression.right);
        const order = compareValues(left, right, this.textOf("CONVFMT"));
        return holds(expression.operator, order) ? 1 : 0;
      }
      case "concatenation": {
        const left = this.text(this.evaluate(expression.left));
        return this.limited(left + this.text(this.evaluate(expression.right)));
      }
      case "match": {
        const text = this.text(this.evaluate(expression.text));
        return this.isMatch(text, expression.pattern) === expression.negated ? 0 : 1;
      }
      case "in": {
        const key = this.key(expression.keys);
        return this.arrayOf(this.cell(expression.array), expression.array).has(key) ? 1 : 0;
      }
      case "unary": {
        const value = this.evaluate(expression.value);
        switch (expression.operator) {
          case "!":
            return isTrue(value) ? 0 : 1;
          case "-":
            return -toNumber(value);
          case "+":
            return toNumber(value);
        }
      }
      // eslint-disable-next-line no-fallthrough -- every operator returns above
      case "step": {
        const before = toNumber(this.evaluate(expression.target));
        this.store(expression.target, before + expression.by);
        return expression.prefix ? before + expression.by : before;
      }
      case "call":
        return this.call(expression.name, expression.args);
      case "builtin":
        return this.builtin(expression.name, expression.args);
      case "getline":
        return this.getline(expression.target, expression.file);
      case "command-getline":
        throw new AwkStop({ key: "option-not-simulated", option: "command | getline" });
    }
  }

  /** The pattern on the right side of `~` or in a function: `/.../` or a text. */
  private pattern(expression: AwkExpression): AwkMatcher {
    return this.matcher(
      expression.kind === "regex" ? expression.source : this.text(this.evaluate(expression)),
    );
  }

  private isMatch(text: string, pattern: AwkExpression): boolean {
    return searchFor(this.pattern(pattern), text, 0, this.budget) !== undefined;
  }

  private getline(target: AwkTarget | undefined, file: AwkExpression | undefined): number {
    let record: string | undefined;
    if (file === undefined) {
      record = this.readMain();
    } else {
      const input = this.files.input(this.text(this.evaluate(file)));
      if (input === undefined) {
        return -1;
      }
      record = input.next(this.separator("RS"), this.budget);
    }
    if (record === undefined) {
      return 0;
    }
    const value = new InputText(record);
    if (target === undefined) {
      this.setRecord(value);
    } else {
      this.store(target, value);
    }
    return 1;
  }

  /** Calls a function of the program. Arrays go by reference, values are copied. */
  private call(name: string, args: readonly AwkExpression[]): AwkValue {
    const definition: AwkFunction | undefined = this.program.functions.get(name);
    if (definition === undefined || args.length > definition.parameters.length) {
      throw new AwkFatal(`line 1: too many arguments in call to ${name}`);
    }
    const cells = args.map((arg) => this.argument(arg));
    const locals = new Map(
      definition.parameters.map((parameter, index) => [parameter, cells[index] ?? newCell()]),
    );
    this.callDepth++;
    if (this.callDepth > MAX_CALL_DEPTH) {
      throw new AwkStop(TOO_LARGE);
    }
    const outer = this.locals;
    this.locals = locals;
    this.returned = undefined;
    this.execute(definition.body);
    this.locals = outer;
    this.callDepth--;
    const value = this.returned;
    this.returned = undefined;
    return value;
  }

  private argument(expression: AwkExpression): Cell {
    if (expression.kind === "variable" && !this.isNumberOfFields(expression.name)) {
      const cell = this.cell(expression.name);
      if (cell.array !== undefined || cell.value === undefined) {
        return newCell(undefined, cell);
      }
    }
    return newCell(this.evaluate(expression));
  }

  // The functions of awk itself.

  private builtin(name: BuiltinFunction, args: readonly AwkExpression[]): AwkValue {
    const [first, second, third] = args;
    const value = (expression: AwkExpression | undefined): AwkValue =>
      expression === undefined ? undefined : this.evaluate(expression);
    const number = (expression: AwkExpression | undefined): number => toNumber(value(expression));
    const text = (expression: AwkExpression | undefined): string => this.text(value(expression));
    switch (name) {
      case "length":
        return this.length(first);
      case "substr":
        return substring(
          text(first),
          number(second),
          third === undefined ? undefined : number(third),
        );
      case "index":
        return text(first).indexOf(text(second)) + 1;
      case "split":
        return this.split(text(first), second, third);
      case "sub":
      case "gsub":
        return this.replace(name === "gsub", args);
      case "match": {
        const searched = text(first);
        const pattern = second === undefined ? undefined : this.pattern(second);
        const found = pattern && searchFor(pattern, searched, 0, this.budget);
        this.setVariable("RSTART", found === undefined ? 0 : found.start + 1);
        this.setVariable("RLENGTH", found === undefined ? -1 : found.end - found.start);
        return this.numberOf("RSTART");
      }
      case "sprintf":
        return this.format(
          "sprintf",
          args.map((arg) => this.evaluate(arg)),
        );
      case "tolower":
        return text(first).replace(/[A-Z]+/gu, (letters) => letters.toLowerCase());
      case "toupper":
        return text(first).replace(/[a-z]+/gu, (letters) => letters.toUpperCase());
      case "int":
        return Math.trunc(number(first));
      case "sqrt":
        return Math.sqrt(number(first));
      case "exp":
        return Math.exp(number(first));
      case "log":
        return Math.log(number(first));
      case "sin":
        return Math.sin(number(first));
      case "cos":
        return Math.cos(number(first));
      case "atan2":
        return Math.atan2(number(first), number(second));
      case "close":
        return this.files.close(text(first));
      case "fflush":
        value(first);
        this.files.flush();
        return 0;
      case "systime":
        return Math.floor(this.context.clock.now() / 1000);
      case "mktime":
        return makeTime(text(first));
      case "strftime": {
        const format = first === undefined ? DATE_FORMAT : text(first);
        const time = second === undefined ? this.context.clock.now() : number(second) * 1000;
        value(third);
        return formatDate(format, Math.floor(time));
      }
      case "rand":
      case "srand":
      case "system":
        throw new AwkStop({ key: "option-not-simulated", option: `${name}()` });
    }
  }

  private length(argument: AwkExpression | undefined): number {
    if (argument === undefined) {
      return this.recordText().length;
    }
    if (argument.kind === "variable" && !this.isNumberOfFields(argument.name)) {
      const cell = this.cell(argument.name);
      const array = cell.array ?? cell.origin?.array;
      if (array !== undefined) {
        return array.size;
      }
    }
    return this.text(this.evaluate(argument)).length;
  }

  private split(
    text: string,
    target: AwkExpression | undefined,
    pattern: AwkExpression | undefined,
  ): number {
    let separator = this.separator("FS");
    if (pattern?.kind === "regex") {
      separator = { kind: "regex", matcher: this.pattern(pattern) };
    } else if (pattern !== undefined) {
      separator = this.separatorOf(this.text(this.evaluate(pattern)), true);
    }
    const parts = splitFields(text, separator, false, this.budget);
    this.steps -= parts.length;
    if (target?.kind === "variable") {
      const array = this.arrayOf(this.cell(target.name), target.name);
      array.clear();
      parts.forEach((part, index) => array.set(String(index + 1), new InputText(part)));
    }
    return parts.length;
  }

  /** `sub` and `gsub`: replaces the first match or all of them and returns their number. */
  private replace(all: boolean, args: readonly AwkExpression[]): number {
    const [pattern, replacement, third] = args;
    if (pattern === undefined || replacement === undefined) {
      return 0;
    }
    const matcher = this.pattern(pattern);
    const parts = replacementParts(this.text(this.evaluate(replacement)));
    const target: AwkTarget =
      third !== undefined && isTarget(third)
        ? third
        : { kind: "field", index: { kind: "number", value: 0 } };
    const text = this.text(this.evaluate(target));
    let result = "";
    let count = 0;
    let copied = 0;
    let from = 0;
    let previousEnd = -1;
    while (from <= text.length && (all || count === 0)) {
      this.step();
      const found = searchFor(matcher, text, from, this.budget);
      if (found === undefined) {
        break;
      }
      const isEmpty = found.start === found.end;
      if (!isEmpty || found.start !== previousEnd) {
        result += text.slice(copied, found.start);
        result += parts.join(text.slice(found.start, found.end));
        copied = found.end;
        count++;
      }
      previousEnd = found.end;
      // After an empty match, the search goes on behind the next character.
      from = isEmpty ? found.end + 1 : found.end;
      this.limited(result);
    }
    if (count > 0) {
      this.store(target, this.limited(result + text.slice(copied)));
    }
    return count;
  }

  private format(name: "printf" | "sprintf", values: readonly AwkValue[]): string {
    const [first, ...rest] = values;
    const format = this.text(first);
    const formatted = formatAwk(format, rest, this.textOf("CONVFMT"));
    switch (formatted.kind) {
      case "text":
        return this.limited(formatted.text);
      case "too-few-arguments":
        throw this.runTimeError(`not enough arguments passed to ${name}("${format}")`);
      case "improper-conversion":
        throw this.runTimeError(
          `improper conversion(number ${String(formatted.number)}) in ${name}("${format}")`,
        );
      case "too-long":
        throw new AwkStop(TOO_LARGE);
    }
  }

  /** mawk's `rt_error`, which also says where in the input the program was. */
  private runTimeError(message: string): AwkFatal {
    const where = `FILENAME="${this.textOf("FILENAME")}" FNR=${this.textOf("FNR")} NR=${this.textOf("NR")}`;
    return new AwkFatal(`run time error: ${message}\n\t${where}`);
  }
}

function calculate(operator: ArithmeticOperator, left: number, right: number): number {
  switch (operator) {
    case "+":
      return left + right;
    case "-":
      return left - right;
    case "*":
      return left * right;
    case "/":
      return left / right;
    case "%":
      return left % right;
    case "^":
      // pow(3) gives 1 for a base of 1, where JavaScript has not a number.
      return left === 1 ? 1 : left ** right;
  }
}

function holds(operator: ComparisonOperator, order: number): boolean {
  switch (operator) {
    case "<":
      return order < 0;
    case "<=":
      return order <= 0;
    case "==":
      return order === 0;
    case "!=":
      return order !== 0;
    case ">":
      return order > 0;
    case ">=":
      return order >= 0;
  }
}

/** Rounds a half to the even neighbour, like rint(3). */
function roundToEven(value: number): number {
  const rounded = Math.round(value);
  return Math.abs(value % 1) === 0.5 && rounded % 2 !== 0 ? rounded - 1 : rounded;
}

/** `substr`: the characters from `start` (from 1) on, at most `length`. */
function substring(text: string, start: number, length: number | undefined): string {
  const from = roundToEven(start);
  const to = length === undefined ? Number.POSITIVE_INFINITY : from + roundToEven(length);
  return to > from ? text.slice(Math.max(0, from - 1), Math.max(0, to - 1)) : "";
}

/**
 * The replacement of `sub` and `gsub`, split where the matched text belongs: at every `&`. `\&`
 * is an ordinary `&`, and `\\&` a backslash before the matched text.
 */
function replacementParts(replacement: string): string[] {
  const parts: string[] = [];
  let part = "";
  for (let index = 0; index < replacement.length; index++) {
    if (replacement.startsWith("\\\\&", index)) {
      part += "\\";
      index++;
    } else if (replacement.startsWith("\\&", index)) {
      part += "&";
      index++;
    } else if (replacement[index] === "&") {
      parts.push(part);
      part = "";
    } else {
      part += replacement[index] ?? "";
    }
  }
  return [...parts, part];
}

/** `mktime("YYYY MM DD HH MM SS")` in UTC, or -1. */
function makeTime(text: string): number {
  const numbers = text.trim().split(/\s+/u).map(textToNumber);
  const [year, month, day, hour, minute, second] = numbers;
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined ||
    second === undefined
  ) {
    return -1;
  }
  const months = year * 12 + month - 1;
  const days = daysFromDate(Math.floor(months / 12), (((months % 12) + 12) % 12) + 1, 1) + day - 1;
  return days * (MILLISECONDS_PER_DAY / 1000) + hour * 3600 + minute * 60 + second;
}
