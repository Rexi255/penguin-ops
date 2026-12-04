// The model of the developer bench (ROADMAP M3.16, ADR 0015, ADR 0079, ADR 0127): a ticket of any
// level, started at any of its steps in any language for a reference player, with the terminal and
// the ticket's progress that the bench shows. A reference solution is played by typing its lines
// into the terminal and pressing Enter, so that the bench shows exactly what a player would see;
// a new language starts the ticket again from its checkpoint, as the game does. The functions are
// pure, so the tests need no DOM.

import type { Content, Level, MandatoryLanguage } from "@penguin-ops/content";
import { createGameClock } from "@penguin-ops/engine";
import {
  DeveloperModeError,
  levelSetup,
  REFERENCE_PLAYERS,
  resumeTicket,
  startAtStep,
} from "@penguin-ops/gameplay";

import {
  createTerminal,
  insertText,
  interrupt,
  submit,
  type TerminalState,
} from "../terminal/terminal-model";
import {
  applyGameEvents,
  progressFromRecord,
  type TicketProgress,
  ticketRecordOf,
} from "../tickets/ticket-progress";

/** The players the bench plays as: the two names of the content tests, so no rule sees one. */
export const BENCH_PLAYERS = REFERENCE_PLAYERS;

/** What the bench plays: a level from a step, in a language, as a player. */
export interface BenchChoice {
  readonly levelId: string;
  /** The step to play first; `undefined` starts the level from the beginning. */
  readonly step: string | undefined;
  readonly language: MandatoryLanguage;
  readonly player: string;
}

/** The ticket on the bench: what it plays, its terminal and its progress. */
export interface BenchTicket {
  readonly choice: BenchChoice;
  readonly level: Level;
  /** The terminal the bench's terminal component starts with. */
  readonly terminal: TerminalState;
  readonly progress: TicketProgress;
}

/** The level `levelId` of `content`; throws a DeveloperModeError if there is none. */
function levelOf(content: Content, levelId: string): Level {
  const level = content.levels.get(levelId);
  if (level === undefined) {
    throw new DeveloperModeError(`there is no level "${levelId}"`);
  }
  return level;
}

/**
 * Starts the ticket of `choice` at the game time `time` (`startAtStep`): the steps before the
 * chosen one are completed, with their messages, as in a game resumed there.
 *
 * Throws a DeveloperModeError for an unknown level or step.
 */
export function startBenchTicket(content: Content, choice: BenchChoice, time: number): BenchTicket {
  const level = levelOf(content, choice.levelId);
  const clock = createGameClock(time);
  const setup = levelSetup(content, choice.levelId, choice.language, choice.player);
  const session = startAtStep(setup, clock, choice.step);
  const steps = level.steps ?? [];
  const index = choice.step === undefined ? 0 : steps.findIndex((step) => step.id === choice.step);
  const checkpoint = index > 0 ? steps[index - 1]?.id : undefined;
  const progress = progressFromRecord(level, {
    level: level.id,
    solved: false,
    ...(checkpoint === undefined ? {} : { checkpoint }),
    hintsShown: 0,
    reachedExtraGoals: [],
  });
  return { choice, level, terminal: createTerminal(session, clock.now()), progress };
}

/**
 * The ticket in `language`, started again from its checkpoint with what it reached, as the game
 * does when the player changes the language (ADR 0012, `resumeTicket`). `terminal` is the
 * terminal's latest state; the new terminal starts empty at its game time.
 */
export function switchBenchLanguage(
  content: Content,
  ticket: BenchTicket,
  terminal: TerminalState,
  language: MandatoryLanguage,
): BenchTicket {
  const choice = { ...ticket.choice, language };
  const clock = createGameClock(terminal.time);
  const setup = levelSetup(content, choice.levelId, language, choice.player);
  const session = resumeTicket(setup, clock, ticketRecordOf(ticket.level, ticket.progress));
  return { ...ticket, choice, terminal: createTerminal(session, clock.now()) };
}

/** The numbers of the level's reference solutions, counted from 1 as the content tests do. */
export function solutionNumbers(level: Level): readonly number[] {
  return level.solutions.map((_lines, index) => index + 1);
}

/**
 * Plays the reference solution number `solution` of the ticket in the terminal `terminal` (its
 * latest state) with `columns` columns: an input line the developer left is dropped as by
 * Ctrl+C, then each line of the solution is typed and entered, also after the ticket is solved
 * (ADR 0079). The progress follows the game events of every line.
 *
 * Throws a DeveloperModeError if the level has no such reference solution.
 */
export function playSolution(
  ticket: BenchTicket,
  terminal: TerminalState,
  solution: number,
  columns: number,
): BenchTicket {
  const { level } = ticket;
  const lines = Number.isInteger(solution) ? level.solutions[solution - 1] : undefined;
  if (lines === undefined) {
    throw new DeveloperModeError(
      `the level "${level.id}" has no reference solution ${String(solution)}`,
    );
  }
  let state =
    terminal.line === "" && terminal.pending === undefined ? terminal : interrupt(terminal);
  let { progress } = ticket;
  for (const line of lines) {
    const before = state;
    state = submit(insertText(state, line, columns), columns, progress.hintsShown);
    // Every input that runs brings a list of its own (`TerminalState.gameEvents`).
    if (state.gameEvents !== before.gameEvents) {
      progress = applyGameEvents(progress, state.gameEvents);
    }
  }
  return { ...ticket, terminal: state, progress };
}
