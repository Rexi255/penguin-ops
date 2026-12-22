// The playground (ROADMAP M4.8a, ADR 0017, ADR 0165): a terminal session on a base world without
// a ticket. The player tries commands freely; nothing is evaluated, so the session is never
// solved, gives no XP, no extra goals and no tips, and the game keeps nothing of it: every visit
// starts fresh from `content/playground.yaml`. It runs inputs exactly like a level session
// (`runShellInput`), so the terminal behaves the same in both.

import {
  type BaseWorld,
  type Content,
  DEFAULT_WORLD_ID,
  type Playground,
} from "@penguin-ops/content";
import type { GameClock } from "@penguin-ops/engine";

import {
  type IncompleteInput,
  type InputOptions,
  runShellInput,
  type InteractiveOptions,
  type ShellInputResult,
  type WaitingInput,
  type ShellState,
  startShell,
} from "./level-session";

/** What a playground session needs to start. */
export interface PlaygroundSetup {
  readonly playground: Playground;
  /** The playground's base world (`playground.world`, or the standard world). */
  readonly world: BaseWorld;
  /** The player's Linux user name (ADR 0019). */
  readonly player: string;
  /** Whether the player may use `sudo` (`mayUseSudo`, ADR 0188). */
  readonly usesSudo?: boolean;
}

/** The state of a visit to the playground. */
export interface PlaygroundSession extends ShellState {
  readonly playground: Playground;
}

/** The result of submitting an input in the playground: no game events, ever. */
export type PlaygroundInputResult = IncompleteInput | ShellInputResult<PlaygroundSession>;

/** The playground files have no prose (ADR 0165), so no texts are needed to build its world. */
const NO_FILE_TEXTS: ReadonlyMap<string, string> = new Map();

/** The setup of the content's playground for the player `player`. */
export function playgroundSetup(
  content: Content,
  player: string,
  usesSudo = false,
): PlaygroundSetup {
  const { playground } = content;
  const world = content.worlds.get(playground.world ?? DEFAULT_WORLD_ID);
  if (world === undefined) {
    // loadContent never returns a playground without its world.
    throw new Error("the content has no world for the playground");
  }
  return { playground, world, player, usesSudo };
}

/**
 * Starts a fresh visit to the playground: builds its world with the player's account at the
 * clock's time and logs the player in on the start host in the start directory, like
 * `startLevel`. Throws what `startLevel` throws for a start that cannot be built.
 */
export function startPlayground(setup: PlaygroundSetup, clock: GameClock): PlaygroundSession {
  const { playground, world, player, usesSudo } = setup;
  const { world: built, shell } = startShell(
    world,
    playground,
    player,
    NO_FILE_TEXTS,
    clock,
    usesSudo,
  );
  return { playground, world: built, shell, commandsUsed: [] };
}

/**
 * Runs an input of the player in the playground like `runInput` runs it in a level, but
 * evaluates no rules and reports no game events: not even the game command `hint`, which has no
 * ticket to give a hint for here.
 */
export function runPlaygroundInput(
  session: PlaygroundSession,
  input: string,
  options: InteractiveOptions,
): PlaygroundInputResult | WaitingInput<PlaygroundSession>;
export function runPlaygroundInput(
  session: PlaygroundSession,
  input: string,
  options: InputOptions,
): PlaygroundInputResult;
export function runPlaygroundInput(
  session: PlaygroundSession,
  input: string,
  options: InputOptions | InteractiveOptions,
): PlaygroundInputResult | WaitingInput<PlaygroundSession> {
  return runShellInput(session, input, options);
}
