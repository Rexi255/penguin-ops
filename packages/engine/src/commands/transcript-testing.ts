// Tests as transcripts: a text with lines of input after `$ ` and, below each, what the terminal
// shows then, with standard output and standard error mixed like on a real terminal. An exit status
// other than 0 follows as `[1]`, a game notice as `<option-not-simulated -Z>`. All inputs of one
// transcript run after each other in one session with every command of the game. Only tests use it.

import { createGameClock } from "../clock";
import { createCommandLookup } from "../command-registry";
import { runScript, type ShellEvent } from "../interpreter";
import { parse } from "../parser";
import { createSession } from "../session";
import type { NodeSpec } from "../world-builder";
import { COMMANDS } from ".";
import { TEST_TIME, testWorld } from "./test-shell";

/** Runs the inputs of `transcript` as `user` in a world with `files` and returns what happened. */
export function replay(
  transcript: string,
  files: Readonly<Record<string, NodeSpec>> = {},
  user = "alice",
): string {
  const clock = createGameClock(TEST_TIME);
  const commands = createCommandLookup(COMMANDS);
  let world = testWorld(files);
  let session = createSession(world, "ws01", user);
  let text = "\n";
  for (const line of transcript.split("\n").filter((line) => line.startsWith("$ "))) {
    const parsed = parse(line.slice(2));
    if (!parsed.ok) {
      throw new Error(`test input does not parse: ${line}`);
    }
    const terminal = { columns: 80 };
    const result = runScript({ world, session, script: parsed.script, commands, clock, terminal });
    ({ world, session } = result);
    const shown = result.events.map(describeEvent).join("");
    const separator = shown === "" || shown.endsWith("\n") ? "" : "\n";
    const status = session.exitStatus === 0 ? "" : `[${String(session.exitStatus)}]\n`;
    text += `${line}\n${shown}${separator}${status}`;
  }
  return text;
}

function describeEvent(event: ShellEvent): string {
  switch (event.kind) {
    case "output":
      return event.text;
    case "notice": {
      const { key, ...values } = event.notice;
      return `<${[key, ...Object.values(values)].join(" ")}>`;
    }
    case "unsupported":
      return `<unsupported ${event.feature}>`;
    case "clear-screen":
    case "game-output":
    case "full-screen":
      return `<${event.kind}>`;
  }
}
