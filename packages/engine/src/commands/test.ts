// The bash builtins `test` and `[`, following bash 5.2's `test.c`: up to four arguments are read
// by the rules that POSIX gives for each number of arguments, more of them by a small grammar with
// `!`, `-a`, `-o` and parentheses. An expression that is not valid writes a message and has exit
// status 2. The game has no block devices, pipes and sockets, so the tests for them are false; `-N` needs access times and `-o NAME` shell options, which stop with a game notice.

import { legalNumber } from "../bash-number";
import { builtinError } from "../builtins";
import type { RegisteredCommand } from "../command-registry";
import { fileStatus } from "../file-status";
import type { FsNode } from "../fs-node";
import { hostOf, isSameInode } from "../fs-tree";
import type { CommandContext, CommandResult } from "../interpreter";
import { lookup, lookupLink } from "../lookup";
import { hasPermission } from "../permissions";

/** The exit status after an expression that is not valid, bash's `TEST_ERREXIT_STATUS`. */
const SYNTAX_ERROR = 2;

const SETUID = 0o4000;
const SETGID = 0o2000;
const STICKY = 0o1000;

const UNARY_OPERATORS: ReadonlySet<string> = new Set(
  Array.from("abcdefghknoprstuvwxzGLOSNR", (letter) => `-${letter}`),
);

/** The numeric comparisons by their operator. */
const COMPARISONS: ReadonlyMap<string, (left: bigint, right: bigint) => boolean> = new Map<
  string,
  (left: bigint, right: bigint) => boolean
>([
  ["-eq", (left, right) => left === right],
  ["-ne", (left, right) => left !== right],
  ["-lt", (left, right) => left < right],
  ["-le", (left, right) => left <= right],
  ["-gt", (left, right) => left > right],
  ["-ge", (left, right) => left >= right],
]);

const BINARY_OPERATORS: ReadonlySet<string> = new Set([
  "=",
  "==",
  "!=",
  "<",
  ">",
  "-nt",
  "-ot",
  "-ef",
  ...COMPARISONS.keys(),
]);

/** Ends the evaluation with bash's message for an expression that is not valid. */
class TestSyntaxError extends Error {}

/** Ends the evaluation at an operator that the game does not simulate. */
class TestNotSimulated extends Error {
  constructor(readonly operator: string) {
    super(operator);
  }
}

export const testCommand: RegisteredCommand = {
  name: "test",
  run: (context) => evaluate(context, context.args),
};

export const testBracket: RegisteredCommand = {
  name: "[",
  run: (context) => {
    if (context.args.at(-1) !== "]") {
      context.stderr(builtinError(context.name, "missing `]'"));
      return { exitStatus: SYNTAX_ERROR };
    }
    return evaluate(context, context.args.slice(0, -1));
  },
};

function evaluate(context: CommandContext, args: readonly string[]): CommandResult {
  try {
    return { exitStatus: new Expression(context, args).evaluate() ? 0 : 1 };
  } catch (failure) {
    if (failure instanceof TestSyntaxError) {
      context.stderr(builtinError(context.name, failure.message));
      return { exitStatus: SYNTAX_ERROR };
    }
    if (failure instanceof TestNotSimulated) {
      return { stop: { key: "option-not-simulated", option: failure.operator } };
    }
    throw failure;
  }
}

/** One evaluation of the words `args`. */
class Expression {
  private position = 0;

  constructor(
    private readonly context: CommandContext,
    private readonly args: readonly string[],
  ) {}

  evaluate(): boolean {
    const value = this.byArgumentCount();
    const rest = this.args[this.position];
    if (rest !== undefined) {
      throw new TestSyntaxError(
        rest.startsWith("-") ? `syntax error: \`${rest}' unexpected` : "too many arguments",
      );
    }
    return value;
  }

  /** `posixtest`: the rules for up to four arguments. */
  private byArgumentCount(): boolean {
    const [first = "", , , last] = this.args;
    switch (this.args.length) {
      case 0:
        return false;
      case 1:
        this.position = 1;
        return first !== "";
      case 2:
        return this.twoArguments();
      case 3:
        return this.threeArguments();
      case 4:
        if (first === "!") {
          this.position = 1;
          return !this.threeArguments();
        }
        if (first === "(" && last === ")") {
          this.position = 1;
          const value = this.twoArguments();
          this.position = 4;
          return value;
        }
        return this.or();
      default:
        return this.or();
    }
  }

  private word(offset = 0): string {
    return this.args[this.position + offset] ?? "";
  }

  private twoArguments(): boolean {
    const operator = this.word();
    const operand = this.word(1);
    if (operator !== "!" && !UNARY_OPERATORS.has(operator)) {
      throw new TestSyntaxError(`${operator}: unary operator expected`);
    }
    this.position += 2;
    return operator === "!" ? operand === "" : this.unary(operator, operand);
  }

  private threeArguments(): boolean {
    const [left, operator, right] = [this.word(), this.word(1), this.word(2)];
    if (BINARY_OPERATORS.has(operator)) {
      this.position += 3;
      return this.binary(left, operator, right);
    }
    if (operator === "-a" || operator === "-o") {
      this.position += 3;
      return operator === "-a" ? left !== "" && right !== "" : left !== "" || right !== "";
    }
    if (left === "!") {
      this.position += 1;
      return !this.twoArguments();
    }
    if (left === "(" && right === ")") {
      this.position += 3;
      return operator !== "";
    }
    throw new TestSyntaxError(`${operator}: binary operator expected`);
  }

  private or(): boolean {
    let value = this.and();
    while (this.word() === "-o") {
      this.position += 1;
      value = this.and() || value;
    }
    return value;
  }

  private and(): boolean {
    let value = this.term();
    while (this.word() === "-a") {
      this.position += 1;
      value = this.term() && value;
    }
    return value;
  }

  private term(): boolean {
    const left = this.args.length - this.position;
    if (left <= 0) {
      throw new TestSyntaxError("argument expected");
    }
    const word = this.word();
    if (word === "!") {
      this.position += 1;
      return !this.term();
    }
    if (word === "(") {
      this.position += 1;
      const value = this.or();
      if (this.position >= this.args.length) {
        throw new TestSyntaxError("`)' expected");
      }
      if (this.word() !== ")") {
        throw new TestSyntaxError(`\`)' expected, found ${this.word()}`);
      }
      this.position += 1;
      return value;
    }
    if (left >= 3 && BINARY_OPERATORS.has(this.word(1))) {
      this.position += 3;
      return this.binary(word, this.word(-2), this.word(-1));
    }
    if (left >= 2 && UNARY_OPERATORS.has(word)) {
      this.position += 2;
      return this.unary(word, this.word(-1));
    }
    this.position += 1;
    return word !== "";
  }

  private unary(operator: string, operand: string): boolean {
    const { session, stdin, terminal } = this.context;
    switch (operator) {
      case "-n":
        return operand !== "";
      case "-z":
        return operand === "";
      case "-v":
        return session.variables.has(operand);
      case "-t":
        switch (legalNumber(operand)) {
          case 0n:
            return stdin.kind === "terminal";
          case 1n:
            return terminal !== undefined;
          case 2n:
            return true;
          case undefined:
          default:
            return false;
        }
      case "-o":
      case "-N":
        throw new TestNotSimulated(operator);
      case "-h":
      case "-L": {
        const { world } = this.context;
        const found = lookupLink(
          hostOf(world, session).root,
          session.credentials,
          session.cwd,
          operand,
        );
        return found.ok && found.node.kind === "symlink";
      }
      default: {
        const found = this.find(operand);
        return found !== undefined && this.fileTest(operator, found.node);
      }
    }
  }

  private fileTest(operator: string, node: FsNode): boolean {
    const { credentials } = this.context.session;
    switch (operator) {
      case "-a":
      case "-e":
        return true;
      case "-f":
        return node.kind === "file";
      case "-d":
        return node.kind === "directory";
      case "-s":
        // A directory always takes up at least one block.
        return fileStatus(node).size > 0;
      case "-c":
        return node.kind === "character-device";
      case "-r":
        return hasPermission(node, credentials, "read");
      case "-w":
        return hasPermission(node, credentials, "write");
      case "-x":
        return hasPermission(node, credentials, "execute");
      case "-O":
        return node.owner === credentials.uid;
      case "-G":
        return node.group === credentials.gid;
      case "-u":
        return (node.mode & SETUID) !== 0;
      case "-g":
        return (node.mode & SETGID) !== 0;
      case "-k":
        return (node.mode & STICKY) !== 0;
      default:
        // `-b`, `-p`, `-R` and `-S`: kinds the game does not have.
        return false;
    }
  }

  private binary(left: string, operator: string, right: string): boolean {
    const compare = COMPARISONS.get(operator);
    if (compare !== undefined) {
      return compare(integer(left), integer(right));
    }
    switch (operator) {
      case "!=":
        return left !== right;
      case "<":
        return left < right;
      case ">":
        return left > right;
      case "-nt":
        return this.isNewer(left, right);
      case "-ot":
        return this.isNewer(right, left);
      case "-ef": {
        const file = this.find(left);
        const other = this.find(right);
        return (
          file !== undefined &&
          other !== undefined &&
          (file.path === other.path || isSameInode(file.node, other.node))
        );
      }
      default:
        return left === right;
    }
  }

  /** Whether `file` was changed after `other`, or only `file` exists. */
  private isNewer(file: string, other: string): boolean {
    const node = this.find(file)?.node;
    return node !== undefined && node.mtime > (this.find(other)?.node.mtime ?? -Infinity);
  }

  private find(path: string): { readonly node: FsNode; readonly path: string } | undefined {
    const { world, session } = this.context;
    const found = lookup(hostOf(world, session).root, session.credentials, session.cwd, path);
    return found.ok ? found : undefined;
  }
}

function integer(text: string): bigint {
  const value = legalNumber(text);
  if (value === undefined) {
    throw new TestSyntaxError(`${text}: integer expression expected`);
  }
  return value;
}
