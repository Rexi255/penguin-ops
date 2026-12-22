// The bash builtin `kill`, following bash 5.2's `builtins/kill.def`: sends a signal to processes
// or lists the signals. It reads its options itself, because `-9`, `-KILL` and `-s KILL` all name
// a signal. The game has no background jobs, so every `%1` is an unknown job.
//
// A signal that would end the player's own shell, terminal or desktop stops the input with a
// game notice. An interactive bash ignores `TERM`, so a plain `kill` of it does nothing.

import { legalNumber } from "../bash-number";
import { BUILTIN_USAGE_STATUS, builtinError } from "../builtins";
import type { RegisteredCommand } from "../command-registry";
import { hostOf } from "../fs-tree";
import { type HostSystem, systemOf, withSystem } from "../host-system";
import { type SignalOutcome, sendSignal } from "../host-system-changes";
import type { CommandContext, CommandResult } from "../interpreter";
import { SIGNAL_NUMBERS, signalName, signalNumber } from "../signals";
import { notSimulated } from "./system-options";

const FAILURE = 1;
const TERM = 15;
const USAGE =
  "kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n";

export const kill: RegisteredCommand = { name: "kill", run: runKill };

function runKill(context: CommandContext): CommandResult {
  const { args, name, stderr } = context;
  const usage = (): CommandResult => {
    stderr(USAGE);
    return { exitStatus: BUILTIN_USAGE_STATUS };
  };
  const fail = (message: string): CommandResult => {
    stderr(builtinError(name, message));
    return { exitStatus: FAILURE };
  };
  if (args.length === 0) {
    return usage();
  }
  if (args[0] === "--help") {
    return notSimulated("--help");
  }
  const chosen: { signal: number | undefined; text: string } = { signal: TERM, text: "TERM" };
  let sawSignal = false;
  let listing = false;
  let index = 0;
  const readSignal = (text: string) => {
    chosen.text = text;
    chosen.signal = decodeSignal(text);
  };
  for (; index < args.length; index++) {
    const word = args[index] ?? "";
    if (word === "-l" || word === "-L") {
      listing = true;
    } else if (word === "-s" || word === "-n") {
      index++;
      const text = args[index];
      if (text === undefined) {
        return fail(`${word}: option requires an argument`);
      }
      readSignal(text);
    } else if (word === "--") {
      index++;
      break;
    } else if (word === "-?") {
      return usage();
    } else if (word.startsWith("-") && !sawSignal) {
      const glued = /^-(?:s[a-z]|n\d)/iu.test(word) && decodeSignal(word.slice(1)) === undefined;
      readSignal(word.slice(glued ? 2 : 1));
      sawSignal = true;
    } else {
      break;
    }
  }
  const operands = args.slice(index);
  if (listing) {
    return listSignals(context, operands);
  }
  if (chosen.signal === undefined) {
    return fail(`${chosen.text}: invalid signal specification`);
  }
  return operands.length === 0 ? usage() : signalAll(context, operands, chosen.signal);
}

/** The number of a signal given as a number from 0 to 64 or a name with or without `SIG`. */
function decodeSignal(text: string): number | undefined {
  const number = legalNumber(text);
  if (number !== undefined) {
    return number >= 0n && number <= 64n ? Number(number) : undefined;
  }
  return text.toUpperCase() === "EXIT" ? 0 : signalNumber(text);
}

function signalAll(
  context: CommandContext,
  operands: readonly string[],
  signal: number,
): CommandResult {
  const { world, session, clock, name, stderr } = context;
  const before = systemOf(hostOf(world, session), clock.now());
  let system: HostSystem = before;
  let succeeded = false;
  const fail = (message: string) => {
    stderr(builtinError(name, message));
  };
  for (const operand of operands) {
    const pid = legalNumber(operand);
    if (pid === undefined) {
      if (/^-?%/u.test(operand)) {
        fail(`${operand}: no such job`);
      } else if (/^-?$/u.test(operand)) {
        fail(`\`${operand}': not a pid or valid job spec`);
      } else {
        fail(`${operand}: arguments must be process or job IDs`);
      }
      continue;
    }
    const outcome = signalPid(context, system, Number(pid), signal);
    switch (outcome.kind) {
      case "sent":
        system = outcome.system;
        succeeded = true;
        break;
      case "no-such-process":
        fail(`(${operand}) - No such process`);
        break;
      case "not-permitted":
        fail(`(${operand}) - Operation not permitted`);
        break;
      case "ends-session":
        return {
          stop: { key: "option-not-simulated", option: `-${signalName(signal) ?? ""}` },
          world: withSystem(world, session, system),
        };
    }
  }
  const exitStatus = succeeded ? 0 : FAILURE;
  return system === before
    ? { exitStatus }
    : { exitStatus, world: withSystem(world, session, system) };
}

/**
 * kill(2): a positive PID is one process, `-PID` a process group. 0 (the shell's own group) and
 * -1 (every process the user may signal) always reach the player's own session.
 */
function signalPid(
  { session, clock }: CommandContext,
  system: HostSystem,
  pid: number,
  signal: number,
): SignalOutcome {
  const { uid } = session.credentials;
  const send = (current: HostSystem, target: number) =>
    sendSignal(current, uid, target, signalName(signal), clock.now());
  if (pid > 0) {
    return send(system, pid);
  }
  if (pid === 0 || pid === -1) {
    return signal === 0 ? { kind: "sent", system } : { kind: "ends-session" };
  }
  const members = system.processes.filter((process) => process.group === -pid);
  let current = system;
  let sent = false;
  for (const member of members) {
    const outcome = send(current, member.pid);
    if (outcome.kind === "ends-session") {
      return outcome;
    }
    if (outcome.kind === "sent") {
      current = outcome.system;
      sent = true;
    }
  }
  if (sent) {
    return { kind: "sent", system: current };
  }
  return { kind: members.length === 0 ? "no-such-process" : "not-permitted" };
}

/** `kill -l`: the table of all signals, or the name of a number and the number of a name. */
function listSignals(context: CommandContext, operands: readonly string[]): CommandResult {
  const { stdout, stderr, name } = context;
  if (operands.length === 0) {
    const cells = SIGNAL_NUMBERS.map(
      (number) => `${String(number).padStart(2)}) SIG${signalName(number) ?? ""}`,
    );
    const rows: string[] = [];
    for (let index = 0; index < cells.length; index += 5) {
      rows.push(cells.slice(index, index + 5).join("\t"));
    }
    stdout(`${rows.join("\n")}\n`);
    return { exitStatus: 0 };
  }
  let exitStatus = 0;
  for (const operand of operands) {
    const number = legalNumber(operand);
    // The exit status of a program that a signal ended is 128 plus the signal's number.
    const signal = number !== undefined && number > 128n ? number - 128n : number;
    const result =
      signal === undefined
        ? decodeSignal(operand)?.toString()
        : signal === 0n
          ? "EXIT"
          : signalName(Number(signal));
    if (result === undefined) {
      stderr(builtinError(name, `${operand}: invalid signal specification`));
      exitStatus = FAILURE;
    } else {
      stdout(`${result}\n`);
    }
  }
  return { exitStatus };
}
