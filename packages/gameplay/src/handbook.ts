// The handbook in the game (ROADMAP M3.11c, ADR 0117): which commands the player has learned, and
// the content test that proves every entry works in the simulated terminal.
//
// A command is learned as soon as the player opens a ticket that teaches it (`teaches` in
// level.yaml), so the handbook has its entry while the player works on that ticket. The handbook
// lists the learned commands in its own order, the order of the curriculum.

import type { Content, Level } from "@penguin-ops/content";
import { createGameClock } from "@penguin-ops/engine";

import { levelSetup } from "./developer-mode";
import { COMMAND_NAMES, runInput, startLevel, type TerminalEvent } from "./level-session";
import { REFERENCE_PLAYERS, REFERENCE_START_TIME } from "./reference-solutions";

/**
 * The commands that the opened tickets `opened` teach, in the order of the handbook's entries
 * `handbookCommands`. A ticket that `levels` lacks teaches nothing.
 */
export function learnedCommands(
  levels: ReadonlyMap<string, Level>,
  handbookCommands: Iterable<string>,
  opened: Iterable<string>,
): readonly string[] {
  const taught = new Set<string>();
  for (const id of opened) {
    for (const command of levels.get(id)?.teaches ?? []) {
      taught.add(command);
    }
  }
  return [...handbookCommands].filter((command) => taught.has(command));
}

/** A problem of a handbook entry found by trying it in the terminal. */
export interface HandbookProblem {
  readonly command: string;
  readonly message: string;
}

/** A path that no level has, as the operand of an option that the check tries. */
const MISSING_PATH = "/handbook-check";

/** An empty input for the options that the check tries: `grep -i TEXT` reads it without a file. */
const NO_INPUT = "< /dev/null";

/** The terminal width of the handbook check. */
const CHECK_COLUMNS = 80;

/**
 * Tries every handbook entry in the simulated terminal and returns all problems:
 *
 * - the command is not one of the simulated commands;
 * - no level teaches the command, so the player never learns it;
 * - an option or an example line uses something the game does not simulate, or is incomplete.
 *
 * Each option runs with a path that does not exist and an empty input (`ls -a /handbook-check <
 * /dev/null`), so that no command waits for input, and each example as it is written, every one in a fresh start of the first
 * level that teaches the command, as the first reference player. A line may name files that this
 * level lacks: errors such as "No such file or directory" are real output, not problems.
 */
export function checkHandbook(content: Content): HandbookProblem[] {
  const problems: HandbookProblem[] = [];
  const simulated = new Set(COMMAND_NAMES);
  for (const entry of content.handbook.entries.values()) {
    const { command } = entry;
    const report = (message: string): void => {
      problems.push({ command, message });
    };
    if (!simulated.has(command)) {
      report("the game does not simulate the command");
      continue;
    }
    const levelId = [...content.levels].find(([, level]) => level.teaches.includes(command))?.[0];
    if (levelId === undefined) {
      report("no level teaches the command");
      continue;
    }
    const lines = [
      ...entry.options.map((option) => `${command} ${option} ${MISSING_PATH} ${NO_INPUT}`),
      ...entry.examples,
    ];
    for (const line of lines) {
      const problem = tryLine(content, levelId, line);
      if (problem !== undefined) {
        report(`the line \`${line}\` ${problem}`);
      }
    }
  }
  return problems;
}

/** Formats a problem: `handbook "ls": message`. */
export function formatHandbookProblem(problem: HandbookProblem): string {
  return `handbook "${problem.command}": ${problem.message}`;
}

/** Runs `line` at the start of the level `levelId`; returns what is wrong with it, if anything. */
function tryLine(content: Content, levelId: string, line: string): string | undefined {
  const clock = createGameClock(REFERENCE_START_TIME);
  const session = startLevel(levelSetup(content, levelId, "en", REFERENCE_PLAYERS[0]), clock);
  const result = runInput(session, line, { clock, terminal: { columns: CHECK_COLUMNS } });
  if (result.kind === "incomplete") {
    return `is incomplete (${result.missing} missing)`;
  }
  const unsimulated = result.terminal.map(unsimulatedFeature).find((what) => what !== undefined);
  return unsimulated === undefined ? undefined : `uses ${unsimulated}`;
}

/** What an event says the game does not simulate, or `undefined` for ordinary output. */
function unsimulatedFeature(event: TerminalEvent): string | undefined {
  switch (event.kind) {
    case "output":
    case "clear-screen":
    case "game-output":
    case "full-screen":
    case "typed":
      return undefined;
    case "syntax-unsupported":
      return `syntax the game does not simulate (${event.feature})`;
    case "unsupported":
      return `a shell feature the game does not simulate (${event.feature})`;
    case "notice":
      return `something "${event.command}" does not simulate (${event.notice.key})`;
  }
}
