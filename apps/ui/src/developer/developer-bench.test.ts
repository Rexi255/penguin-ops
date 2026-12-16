import { DeveloperModeError } from "@penguin-ops/gameplay";
import { describe, expect, test } from "vitest";

import { loadTestContent } from "../content/test-content";
import { insertText, levelSessionOf, type ScreenLine } from "../terminal/terminal-model";
import {
  BENCH_PLAYERS,
  type BenchChoice,
  playSolution,
  solutionNumbers,
  startBenchTicket,
  switchBenchLanguage,
} from "./developer-bench";

const content = loadTestContent();
const TIME = 1_750_000_000_000;
const COLUMNS = 80;

/** The level with steps, a tip and an extra goal that these tests play. */
const STEPS: BenchChoice = {
  levelId: "project-folders",
  step: undefined,
  language: "en",
  player: "alice",
};

function lineText(line: ScreenLine): string {
  switch (line.kind) {
    case "text":
      return line.spans.map((span) => span.text).join("");
    case "notice":
      return `[${line.event.kind}]`;
    case "game":
      return `[${line.message.kind}]`;
  }
}

describe("startBenchTicket", () => {
  test("starts a level from the beginning with an empty terminal", () => {
    const ticket = startBenchTicket(content, STEPS, TIME);
    expect(ticket.level.id).toBe("project-folders");
    expect(ticket.progress).toEqual({
      completedSteps: 0,
      solved: false,
      messages: [],
      reachedExtraGoals: [],
      hintsShown: 0,
    });
    expect(levelSessionOf(ticket.terminal).completedSteps).toBe(0);
    expect(ticket.terminal.screen.lines).toEqual([]);
    expect(ticket.terminal.time).toBe(TIME);
  });

  test("starts at a later step with the steps before it completed", () => {
    const ticket = startBenchTicket(content, { ...STEPS, step: "notes" }, TIME);
    expect(levelSessionOf(ticket.terminal).completedSteps).toBe(1);
    expect(ticket.progress.completedSteps).toBe(1);
    expect(ticket.progress.messages).toEqual([{ kind: "step", say: "step-folders" }]);
    // The checkpoint replays the first reference solution up to the step, so its folders exist.
    expect(ticket.terminal.time).toBeGreaterThan(TIME);
  });

  test("starts at the first step like from the beginning", () => {
    const ticket = startBenchTicket(content, { ...STEPS, step: "folders" }, TIME);
    expect(ticket.progress.completedSteps).toBe(0);
    expect(levelSessionOf(ticket.terminal).completedSteps).toBe(0);
  });

  test("plays as each reference player in each language", () => {
    for (const player of BENCH_PLAYERS) {
      for (const language of ["en", "de"] as const) {
        const ticket = startBenchTicket(content, { ...STEPS, player, language }, TIME);
        expect(ticket.terminal.session.shell.cwd).toBe(`/home/${player}`);
        expect(ticket.choice).toEqual({ ...STEPS, player, language });
      }
    }
  });

  test("rejects an unknown level or step", () => {
    expect(() => startBenchTicket(content, { ...STEPS, levelId: "nothing" }, TIME)).toThrow(
      DeveloperModeError,
    );
    expect(() => startBenchTicket(content, { ...STEPS, step: "nothing" }, TIME)).toThrow(
      DeveloperModeError,
    );
  });
});

describe("solutionNumbers", () => {
  test("counts the reference solutions from 1", () => {
    const { level } = startBenchTicket(content, STEPS, TIME);
    expect(solutionNumbers(level)).toEqual([1, 2, 3]);
  });
});

describe("playSolution", () => {
  test("types and enters every line, so the screen shows prompts, input and output", () => {
    const ticket = startBenchTicket(content, { ...STEPS, levelId: "first-steps" }, TIME);
    const played = playSolution(ticket, ticket.terminal, 1, COLUMNS);
    const screen = played.terminal.screen.lines.map(lineText);
    expect(screen.filter((line) => line.startsWith("alice@"))).toEqual([
      "alice@it-pc03:~$ pwd",
      "alice@it-pc03:~$ ls",
      "alice@it-pc03:~$ cd welcome",
    ]);
    expect(screen).toContain("/home/alice");
    expect(played.progress.solved).toBe(true);
    expect(levelSessionOf(played.terminal).solved).toBe(true);
    expect(played.terminal.line).toBe("");
  });

  test("follows the game events of every line: steps, solved and extra goals", () => {
    const ticket = startBenchTicket(content, STEPS, TIME);
    const played = playSolution(ticket, ticket.terminal, 2, COLUMNS);
    expect(played.progress).toMatchObject({
      completedSteps: 2,
      solved: true,
      reachedExtraGoals: ["readme"],
    });
    expect(played.progress.messages).toContainEqual({ kind: "extra-goal", id: "readme", xp: 20 });
  });

  test("plays on the terminal as it is, also after a jump to a later step", () => {
    const ticket = startBenchTicket(content, { ...STEPS, step: "notes" }, TIME);
    const played = playSolution(ticket, ticket.terminal, 1, COLUMNS);
    const screen = played.terminal.screen.lines.map(lineText);
    expect(screen).toContain(
      "mkdir: cannot create directory ‘/home/alice/projects/relaunch’: File exists",
    );
    expect(played.progress.solved).toBe(true);
  });

  test("drops a line the developer left, as Ctrl+C does", () => {
    const ticket = startBenchTicket(content, { ...STEPS, levelId: "first-steps" }, TIME);
    const typed = insertText(ticket.terminal, "ls -", COLUMNS);
    const played = playSolution(ticket, typed, 2, COLUMNS);
    const screen = played.terminal.screen.lines.map(lineText);
    expect(screen[0]).toBe("alice@it-pc03:~$ ls -^C");
    expect(played.progress.solved).toBe(true);
  });

  test("rejects a solution the level does not have", () => {
    const ticket = startBenchTicket(content, STEPS, TIME);
    for (const solution of [0, 4, 1.5]) {
      expect(() => playSolution(ticket, ticket.terminal, solution, COLUMNS)).toThrow(
        DeveloperModeError,
      );
    }
  });
});

describe("switchBenchLanguage", () => {
  test("starts the ticket again in the language from its checkpoint, with its progress", () => {
    const ticket = startBenchTicket(content, { ...STEPS, step: "notes" }, TIME);
    const typed = insertText(ticket.terminal, "ls", COLUMNS);
    const german = switchBenchLanguage(content, ticket, typed, "de");
    expect(german.choice).toEqual({ ...STEPS, step: "notes", language: "de" });
    expect(german.progress).toBe(ticket.progress);
    expect(levelSessionOf(german.terminal).completedSteps).toBe(1);
    expect(german.terminal.screen.lines).toEqual([]);
    expect(german.terminal.line).toBe("");
    expect(german.terminal.time).toBeGreaterThanOrEqual(typed.time);
  });

  test("keeps a solved ticket solved", () => {
    const ticket = startBenchTicket(content, STEPS, TIME);
    const played = playSolution(ticket, ticket.terminal, 1, COLUMNS);
    const german = switchBenchLanguage(content, played, played.terminal, "de");
    expect(levelSessionOf(german.terminal).solved).toBe(true);
    expect(german.progress.solved).toBe(true);
  });
});
