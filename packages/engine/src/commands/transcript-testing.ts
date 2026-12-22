// Tests as transcripts: a text with lines of input after `$ ` and, below each, what the terminal
// shows then, with standard output and standard error mixed like on a real terminal. An exit status
// other than 0 follows as `[1]`, a game notice as `<option-not-simulated -Z>`. All inputs of one
// transcript run after each other in one session with every command of the game. Only tests use it.

import { createGameClock } from "../clock";
import { createCommandLookup } from "../command-registry";
import { runScript, type ShellEvent, type TypedInput } from "../interpreter";
import { parse } from "../parser";
import { createSession } from "../session";
import type { NodeSpec } from "../world-builder";
import { COMMANDS } from ".";
import { TEST_TIME, testWorld } from "./test-shell";

/** What the player types for a running command: `⌨ text` for a line, `⌨^D` for Ctrl+D. */
const TYPED = "⌨";

/**
 * Runs the inputs of `transcript` as `user` in a world with `files` and returns what happened. An
 * input goes on in the lines after it that start with `> `, like in bash.
 */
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
  for (const block of transcript.split(/^(?=\$ )/mu).filter((part) => part.startsWith("$ "))) {
    const lines = block.slice(2).split("\n");
    const outputStart = lines.findIndex((part, index) => index > 0 && !part.startsWith("> "));
    const input = lines.slice(0, outputStart === -1 ? undefined : outputStart);
    const line = `$ ${input.join("\n")}`;
    const typed = lines
      .slice(input.length)
      .filter((part) => part.includes(TYPED))
      .map((part): TypedInput => {
        // A question may stand before what the player typed.
        const text = part.slice(part.indexOf(TYPED) + TYPED.length);
        return text === "^D" ? { kind: "end" } : { kind: "line", text: text.slice(1) };
      });
    const source = input.map((part, index) => (index === 0 ? part : part.slice(2))).join("\n");
    const aliases = session.aliases;
    const parsed = parse(source, aliases === undefined ? {} : { aliases });
    if (!parsed.ok) {
      throw new Error(`test input does not parse: ${line} (${JSON.stringify(parsed.error)})`);
    }
    const terminal = { columns: 80 };
    const result = runScript({
      world,
      session,
      script: parsed.script,
      commands,
      clock,
      terminal,
      ...(typed.length === 0 ? {} : { typed }),
    });
    ({ world, session } = result);
    const shown = result.events.map(describeEvent).join("");
    if (result.waiting !== undefined) {
      throw new Error(`test input waits for the player: ${line}`);
    }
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
    case "syntax-unsupported":
      return `<unsupported ${event.feature}>`;
    case "typed": {
      const { input } = event;
      return input.kind === "end" ? `${TYPED}^D\n` : `${TYPED} ${input.text}\n`;
    }
    case "clear-screen":
    case "game-output":
    case "full-screen":
      return `<${event.kind}>`;
  }
}
