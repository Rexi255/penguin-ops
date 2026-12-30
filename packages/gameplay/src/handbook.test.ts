import { type Content, formatProblem, loadContent } from "@penguin-ops/content";
import { describe, expect, test } from "vitest";

import { checkHandbook, formatHandbookProblem, learnedCommands } from "./handbook";

/** The progression file of the tests: the one rank `intern` (ADR 0118). */
const PROGRESSION = { file: "content/progression.yaml", text: "format: 1\nranks: [intern]\n" };

/** A valid playground file (ADR 0165). */
const PLAYGROUND = { file: "content/playground.yaml", text: "format: 1\n" };

function yaml(...lines: string[]): string {
  return `${lines.join("\n")}\n`;
}

/** Content with the levels `x` (teaches ls and cat) and `y` (teaches cd) and this handbook. */
function content(commands: readonly string[]): Content {
  const level = (id: string, teaches: string) => ({
    file: `content/levels/${id}/level.yaml`,
    text: yaml(
      "format: 1",
      `id: ${id}`,
      "kind: main",
      `teaches: ${teaches}`,
      "goal:",
      "  output_contains: /home",
      "solutions:",
      "  - [pwd]",
    ),
  });
  const levelCatalog = yaml(
    "title: T",
    "ticket: T",
    "hints: [a, b, c]",
    "explanation: { text: E }",
  );
  const ui = yaml(
    "chapters:",
    "  a: Chapter a",
    "ranks:",
    "  intern: Intern",
    "playground:",
    "  title: Playground",
    "  intro: Intro",
  );
  const names = commands.map((line) => /command: ([a-z]+)/u.exec(line)?.[1] ?? "");
  const handbookCatalog = yaml(
    ...names.map(
      (name, index) =>
        `${name}: { summary: S, text: T, options: { ${optionsOf(commands[index] ?? "")} }, examples: [${examplesOf(commands[index] ?? "")}] }`,
    ),
  );
  const result = loadContent({
    progression: PROGRESSION,
    playground: PLAYGROUND,
    chapters: {
      file: "content/chapters.yaml",
      text: yaml("format: 1", "chapters:", "  - id: a", "    levels: [x, y]"),
    },
    levels: [level("x", "[ls, cat]"), level("y", "[cd]")],
    levelCatalogs: ["x", "y"].flatMap((id) =>
      ["en", "de"].map((language) => ({
        file: `content/levels/${id}/${language}.yaml`,
        text: levelCatalog,
      })),
    ),
    uiCatalogs: ["en", "de"].map((language) => ({ file: `content/ui/${language}.yaml`, text: ui })),
    worlds: [
      {
        file: "content/worlds/office.yaml",
        text: yaml(
          "format: 1",
          "id: office",
          "hosts:",
          "  - name: desk",
          "    groups: [{ name: root, gid: 0 }]",
          "    users: [{ name: root, uid: 0 }]",
        ),
      },
    ],
    handbook: {
      file: "content/handbook/commands.yaml",
      text: yaml("format: 1", "commands:", ...commands),
    },
    handbookCatalogs: ["en", "de"].map((language) => ({
      file: `content/handbook/${language}.yaml`,
      text: handbookCatalog,
    })),
  });
  if (!result.ok) {
    throw new Error(result.problems.map(formatProblem).join("\n"));
  }
  return result.value;
}

/** The option texts of a commands.yaml line for its catalog: `"-a": O`. */
function optionsOf(line: string): string {
  const options = /options: \[([^\]]*)\]/u.exec(line)?.[1] ?? "";
  return options
    .split(",")
    .map((option) => option.trim())
    .filter((option) => option !== "")
    .map((option) => `${option}: O`)
    .join(", ");
}

/** As many example texts as a commands.yaml line has examples. */
function examplesOf(line: string): string {
  const examples = /examples: \[(.*)\] \}$/u.exec(line)?.[1] ?? "";
  return examples
    .split(/, (?=")/u)
    .map(() => "E")
    .join(", ");
}

const LS = '  - { command: ls, options: ["-a", "-l"], examples: ["ls", "ls -l /home"] }';
const CAT = '  - { command: cat, examples: ["cat /etc/hostname"] }';
const CD = '  - { command: cd, examples: ["cd /home"] }';

describe("learnedCommands", () => {
  test("gives the commands of the opened tickets in the handbook's order", () => {
    const { levels, handbook } = content([LS, CAT, CD]);
    const order = handbook.entries.keys();
    expect(learnedCommands(levels, order, [])).toEqual([]);
    expect(learnedCommands(levels, handbook.entries.keys(), ["y"])).toEqual(["cd"]);
    expect(learnedCommands(levels, handbook.entries.keys(), ["y", "x"])).toEqual([
      "ls",
      "cat",
      "cd",
    ]);
  });

  test("ignores tickets the content lacks and commands the handbook lacks", () => {
    const { levels } = content([LS, CAT, CD]);
    expect(learnedCommands(levels, ["cd", "ls"], ["x", "gone"])).toEqual(["ls"]);
  });
});

describe("checkHandbook", () => {
  test("finds no problems in entries that work", () => {
    expect(checkHandbook(content([LS, CAT, CD]))).toEqual([]);
  });

  test("reports a command the game does not simulate and a command no level teaches", () => {
    const problems = checkHandbook(
      content([
        LS,
        CAT,
        CD,
        '  - { command: frobnicate, examples: ["frobnicate"] }',
        '  - { command: pwd, examples: ["pwd"] }',
      ]),
    );
    expect(problems.map(formatHandbookProblem)).toEqual([
      'handbook "frobnicate": the game does not simulate the command',
      'handbook "pwd": no level teaches the command',
    ]);
  });

  test("reports options and examples that the game does not simulate or that are incomplete", () => {
    const problems = checkHandbook(
      content([
        '  - { command: ls, options: ["-a", "-Q"], examples: ["ls", "ls \'open", "ls &"] }',
        '  - { command: cat, examples: ["cat"] }',
        CD,
      ]),
    );
    expect(problems.map(formatHandbookProblem)).toEqual([
      'handbook "ls": the line `ls -Q /handbook-check < /dev/null` uses something "ls" does not simulate (option-not-simulated)',
      'handbook "ls": the line `ls \'open` is incomplete (single-quote missing)',
      'handbook "ls": the line `ls &` uses syntax the game does not simulate (background-job)',
      'handbook "cat": the line `cat` uses something "cat" does not simulate (terminal-input-not-simulated)',
    ]);
  });
});
