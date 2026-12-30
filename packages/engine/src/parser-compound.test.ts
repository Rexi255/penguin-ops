// Compound commands, functions, here-documents and aliases in the parser (ADR 0187).

import { describe, expect, test } from "vitest";

import {
  type AndOrList,
  type Command,
  type Expression,
  parse,
  type ParseError,
  type ParseOptions,
  type Pipeline,
  type Redirection,
  type Script,
} from "./parser";

function scriptOf(input: string, options: ParseOptions = {}): Script {
  const result = parse(input, options);
  if (!result.ok) {
    throw new Error(`unexpected parse error: ${JSON.stringify(result.error)}`);
  }
  return result.script;
}

function errorOf(input: string): ParseError {
  const result = parse(input);
  if (result.ok) {
    throw new Error(`expected a parse error for ${JSON.stringify(input)}`);
  }
  return result.error;
}

function redirectionShape({ fd = "", operator, target }: Redirection): string {
  return `${fd}${operator}${target.raw}`;
}

function expressionShape(expression: Expression | undefined): string {
  return expression?.raw.trim() ?? "-";
}

/** A command as a short string: `KIND(…)` for compound commands, `{words}` for simple ones. */
function commandShape(command: Command): string {
  switch (command.kind) {
    case "simple":
      return `{${[...command.words.map(({ raw }) => raw), ...command.redirections.map(redirectionShape)].join(" ")}}`;
    case "function":
      return `function ${command.name} ${commandShape(command.body)}`;
    case "if":
    case "while":
    case "until":
    case "for":
    case "arithmetic-for":
    case "case":
    case "group":
    case "subshell":
    case "arithmetic":
      return [compoundShape(command), ...command.redirections.map(redirectionShape)].join(" ");
  }
}

function compoundShape(command: Exclude<Command, { kind: "simple" | "function" }>): string {
  switch (command.kind) {
    case "if": {
      const branches = command.branches.map(
        ({ condition, body }) => `${scriptShape(condition)} ? ${scriptShape(body)}`,
      );
      const otherwise = command.otherwise === undefined ? [] : [scriptShape(command.otherwise)];
      return `if(${[...branches, ...otherwise].join(" : ")})`;
    }
    case "while":
    case "until":
      return `${command.kind}(${scriptShape(command.condition)} ? ${scriptShape(command.body)})`;
    case "for": {
      const words = command.words?.map(({ raw }) => raw).join(" ") ?? "<parameters>";
      return `for(${command.name} in ${words} ? ${scriptShape(command.body)})`;
    }
    case "arithmetic-for": {
      const { init, condition, update } = command;
      const head = [init, condition, update].map(expressionShape).join("; ");
      return `for((${head}) ? ${scriptShape(command.body)})`;
    }
    case "case": {
      const clauses = command.clauses.map(
        ({ patterns, body, terminator }) =>
          `${patterns.map(({ raw }) => raw).join("|")}: ${scriptShape(body)}${terminator}`,
      );
      return `case(${[command.word.raw, ...clauses].join(" ")})`;
    }
    case "group":
    case "subshell":
      return `${command.kind}(${scriptShape(command.body)})`;
    case "arithmetic":
      return `arithmetic(${expressionShape(command.expression)})`;
  }
}

function pipelineShape({ negated, commands }: Pipeline): string {
  return `${negated === true ? "! " : ""}${commands.map(commandShape).join(" | ")}`;
}

function listShape({ first, rest }: AndOrList): string {
  return [
    pipelineShape(first),
    ...rest.map(({ operator, pipeline }) => `${operator} ${pipelineShape(pipeline)}`),
  ].join(" ");
}

function scriptShape(script: Script): string {
  return script.lists.map(listShape).join("; ");
}

function shape(input: string, options?: ParseOptions): string {
  return scriptShape(scriptOf(input, options));
}

describe("parse: compound commands", () => {
  test.each([
    ["if a; then b; fi", "if({a} ? {b})"],
    ["if a; b; then c; d; else e; fi", "if({a}; {b} ? {c}; {d} : {e})"],
    ["if a\nthen b\nelif c; then d\nelse e\nfi", "if({a} ? {b} : {c} ? {d} : {e})"],
    ["while a; do b; done", "while({a} ? {b})"],
    ["until a; do b; done", "until({a} ? {b})"],
    ["for i in 1 2; do a $i; done", "for(i in 1 2 ? {a $i})"],
    ["for i in; do a; done", "for(i in  ? {a})"],
    ["for i; do a; done", "for(i in <parameters> ? {a})"],
    ["for i do a; done", "for(i in <parameters> ? {a})"],
    ["for i\nin 1\ndo a\ndone", "for(i in 1 ? {a})"],
    ["for ((i=0; i<3; i++)); do a; done", "for((i=0; i<3; i++) ? {a})"],
    ["for ((;;)) do a; done", "for((-; -; -) ? {a})"],
    ["case x in a) b;; c|d) e;& (f) ;;& *) g; esac", "case(x a: {b};; c|d: {e};& f: ;;& *: {g};;)"],
    ["case x in esac", "case(x)"],
    ["{ a; b; }", "group({a}; {b})"],
    ["{ a\n}", "group({a})"],
    ["(a; b)", "subshell({a}; {b})"],
    ["( (a) )", "subshell(subshell({a}))"],
    ["((x = 1))", "arithmetic(x = 1)"],
    ["a && (b) || { c; }", "{a} && subshell({b}) || group({c})"],
    ["a | while b; do c; done", "{a} | while({b} ? {c})"],
    ["! a | b", "! {a} | {b}"],
    ["!", "! {}"],
    ["! ; a", "! {}; {a}"],
    ["! !\na", "{}; {a}"],
    ["true && ! false", "{true} && ! {false}"],
    ["for i in 1; do a; done > f 2>&1", "for(i in 1 ? {a}) >f 2>&1"],
    ["echo if then fi", "{echo if then fi}"],
  ])("%j", (input, expected) => {
    expect(shape(input)).toBe(expected);
  });

  test.each([
    ["f() { a; }", "function f group({a})"],
    ["f ()\n{ a; }", "function f group({a})"],
    ["function f { a; }", "function f group({a})"],
    ["function f() (a)", "function f subshell({a})"],
    ["f() { a; } > out", "function f group({a}) >out"],
    ["f() if a; then b; fi", "function f if({a} ? {b})"],
  ])("function %j", (input, expected) => {
    expect(shape(input)).toBe(expected);
  });

  test("the bodies of nested compound commands", () => {
    expect(shape("for f in *; do if a; then case $f in x) b;; esac; fi; done")).toBe(
      "for(f in * ? if({a} ? case($f x: {b};;)))",
    );
  });
});

describe("parse: redirections of more than files", () => {
  test.each([
    ["ls 2>&1", "{ls 2>&1}"],
    ["ls >&2", "{ls >&2}"],
    ["cat <&3", "{cat <&3}"],
    ["ls &> out", "{ls &>out}"],
    ["ls &>> out", "{ls &>>out}"],
    ["ls |& wc", "{ls 2>&1} | {wc}"],
    ["cat <<< hi", "{cat <<<hi}"],
  ])("%j", (input, expected) => {
    expect(shape(input)).toBe(expected);
  });

  test("a here-document holds its lines as parts, unless its word is quoted", () => {
    const lines = (input: string): unknown => {
      const command = scriptOf(input).lists[0]?.first.commands[0];
      return command?.kind === "simple" ? command.redirections[0]?.target.parts : undefined;
    };
    expect(lines("cat <<E\na $x\nE\n")).toMatchObject([
      { kind: "text", text: "a " },
      { kind: "parameter", name: "x" },
      { kind: "text", text: "\n" },
    ]);
    expect(lines("cat <<'E'\na $x\nE\n")).toMatchObject([{ kind: "text", text: "a $x\n" }]);
    expect(lines("cat <<-E\n\t\ta\n\tE\n")).toMatchObject([{ kind: "text", text: "a\n" }]);
  });

  test("two here-documents on one line are read one after the other", () => {
    expect(shape("a <<X; b <<Y\n1\nX\n2\nY\nc")).toBe("{a <<X}; {b <<Y}; {c}");
  });
});

describe("parse: aliases", () => {
  const aliases = new Map([
    ["ll", "ls -l"],
    ["ls", "ls --color"],
    ["sudo", "sudo "],
    ["two", "a; b"],
    ["loop", "for i in 1; do"],
  ]);

  test.each([
    ["ll x", "{ls --color -l x}"],
    ["ls", "{ls --color}"],
    ["x=1 ll", "{ls --color -l}"],
    ["echo ll", "{echo ll}"],
    ["\\ll", "{\\ll}"],
    ['"ll"', '{"ll"}'],
    ["sudo ll", "{sudo ls --color -l}"],
    ["two", "{a}; {b}"],
    ["a | ll", "{a} | {ls --color -l}"],
    ["loop ll; done", "for(i in 1 ? {ls --color -l})"],
  ])("%j", (input, expected) => {
    expect(shape(input, { aliases })).toBe(expected);
  });
});

describe("parse: incomplete compound commands", () => {
  test.each([
    ["if a", "rest"],
    ["if a; then b", "rest"],
    ["while a; do", "rest"],
    ["for i in 1 2", "rest"],
    ["case x in", "rest"],
    ["{ a; b", "rest"],
    ["(a", "rest"],
    ["f()", "rest"],
    ["cat <<E", "here-document"],
    ["cat <<E\nline", "here-document"],
    ["echo $(a", "closing-parenthesis"],
    ["echo `a", "backquote"],
    ["echo $(if a; then b)", undefined],
  ])("%j", (input, missing) => {
    const error = errorOf(input);
    expect(error.kind === "incomplete" ? error.missing : undefined).toBe(missing);
  });
});

describe("parse: errors of compound commands", () => {
  test.each([
    ["fi", "fi"],
    ["a; done", "done"],
    ["if; then a; fi", ";"],
    ["if a; then; fi", ";"],
    ["if a; then fi", "fi"],
    ["while a; do done", "done"],
    ["for i in 1; a; done", "a"],
    ["{ a; } b", "b"],
    ["()", ")"],
    ["(a))", ")"],
    ["case x in a) b;; c\nd", "newline"],
    ["f() a", "a"],
    ["ls >&", "newline"],
  ])("%j near %j", (input, near) => {
    expect(errorOf(input)).toMatchObject({ kind: "syntax", near });
  });

  test("an array in a declaration is unsupported, elsewhere it is an error", () => {
    expect(errorOf("declare -a a=(1 2)")).toEqual({
      kind: "unsupported",
      feature: "array",
      start: 11,
    });
    expect(errorOf("export a+=(1)")).toMatchObject({ kind: "unsupported", feature: "array" });
    expect(errorOf("echo a=(1)")).toMatchObject({ kind: "syntax", near: "(" });
    expect(errorOf("declare a= (1)")).toMatchObject({ kind: "syntax", near: "(" });
  });

  test("the lists on the lines before the error come with it", () => {
    const result = parse("a\nb; c\nd; fi\ne");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.before !== undefined && scriptShape(result.before)).toBe(
      "{a}; {b}; {c}",
    );
  });
});
