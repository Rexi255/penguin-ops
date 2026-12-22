// Changes of the running system (`host-system.ts`): signals to processes and what systemd does
// with its units. Every change keeps processes, units and journal consistent with each other, so
// a killed daemon is gone from `ps`, `failed` in `systemctl` and explained in `journalctl`.

import {
  findProcess,
  findUnit,
  type HostSystem,
  type JournalEntry,
  nextPid,
  type Process,
  type Unit,
} from "./host-system";
import { startEntries } from "./host-system-default-journal";
import type { Uid } from "./ids";
import { defaultAction, signalNumber } from "./signals";

/** What came of a signal. */
export type SignalOutcome =
  | { readonly kind: "sent"; readonly system: HostSystem }
  /** ESRCH: no process has the PID. */
  | { readonly kind: "no-such-process" }
  /** EPERM: the process belongs to somebody else. */
  | { readonly kind: "not-permitted" }
  /** The signal would end or stop the player's own shell, terminal or desktop. */
  | { readonly kind: "ends-session" };

/** The signals after which systemd counts the end of a service as clean. */
const CLEAN_SIGNALS: ReadonlySet<string> = new Set(["HUP", "INT", "TERM", "PIPE"]);

const SYSTEMD = { identifier: "systemd", pid: 1 };
const NOTICE = 5;
const WARNING = 4;
const INFO = 6;
const ERROR = 3;

/** Whether the player's session would not survive the end of `process`. */
export function carriesSession(system: HostSystem, process: Process): boolean {
  if (system.logins.some((login) => login.tty === process.tty)) {
    return true;
  }
  let current = findProcess(system, system.shellPid);
  while (current !== undefined && current.pid !== 1) {
    if (current.pid === process.pid) {
      return true;
    }
    current = findProcess(system, current.ppid);
  }
  return false;
}

/** Whether `process` is a thread of the kernel, which signals cannot reach. */
export function isKernelThread(process: Process): boolean {
  return process.session === 0;
}

/**
 * Sends the signal `signal` (a name without `SIG`, or undefined for signal 0, which only checks)
 * to the process `pid` as the user `uid`, like kill(2).
 */
export function sendSignal(
  system: HostSystem,
  uid: Uid,
  pid: number,
  signal: string | undefined,
  now: number,
): SignalOutcome {
  const process = findProcess(system, pid);
  if (process === undefined) {
    return { kind: "no-such-process" };
  }
  if (uid !== 0 && process.uid !== uid) {
    return { kind: "not-permitted" };
  }
  const unchanged: SignalOutcome = { kind: "sent", system };
  if (signal === undefined || process.pid === 1 || isKernelThread(process)) {
    return unchanged;
  }
  const handled = signal !== "KILL" && signal !== "STOP" && process.handles?.includes(signal);
  if (handled === true) {
    return unchanged;
  }
  const action = defaultAction(signal);
  switch (action) {
    case "ignore":
      return unchanged;
    case "continue":
      return process.state === "T"
        ? { kind: "sent", system: withState(system, pid, "S") }
        : unchanged;
    case "stop":
      return carriesSession(system, process)
        ? { kind: "ends-session" }
        : { kind: "sent", system: withState(system, pid, "T") };
    case "terminate":
      return carriesSession(system, process)
        ? { kind: "ends-session" }
        : { kind: "sent", system: terminate(system, process, signal, now) };
  }
}

function withState(system: HostSystem, pid: number, state: "S" | "T"): HostSystem {
  return {
    ...system,
    processes: system.processes.map((process) =>
      process.pid === pid ? { ...process, state } : process,
    ),
  };
}

/** Ends `process`; if it is the main process of a service, systemd notices. */
function terminate(system: HostSystem, process: Process, signal: string, now: number): HostSystem {
  const unit = system.units.find((candidate) => candidate.mainPid === process.pid);
  if (unit === undefined) {
    return removeProcesses(system, new Set([process.pid]));
  }
  const clean = CLEAN_SIGNALS.has(signal);
  const log = (priority: number, message: string): JournalEntry => ({
    ...{ ...SYSTEMD, time: now, unit: unit.name, priority, message: `${unit.name}: ${message}` },
  });
  const number = String(signalNumber(signal) ?? 0);
  const ended = addEntries(
    endService(system, unit, `code=killed, signal=${signal}`, now, clean ? undefined : "signal"),
    clean
      ? [log(INFO, "Deactivated successfully.")]
      : [
          log(NOTICE, `Main process exited, code=killed, status=${number}/${signal}`),
          log(WARNING, "Failed with result 'signal'."),
        ],
  );
  if (unit.restart === "no" || (unit.restart === "on-failure" && clean)) {
    return ended;
  }
  const scheduled = log(INFO, "Scheduled restart job, restart counter is at 1.");
  return startUnit(addEntries(ended, [scheduled]), unit.name, now).system;
}

/** Removes the processes `pids`; their children go to PID 1. */
function removeProcesses(system: HostSystem, pids: ReadonlySet<number>): HostSystem {
  return {
    ...system,
    processes: system.processes
      .filter((process) => !pids.has(process.pid))
      .map((process) => (pids.has(process.ppid) ? { ...process, ppid: 1 } : process)),
  };
}

/** Removes the processes of `unit` and sets it to `inactive`, or to `failed` with a `result`. */
function endService(
  system: HostSystem,
  unit: Unit,
  exit: string,
  now: number,
  result?: string,
): HostSystem {
  const pids = new Set(
    system.processes.filter((process) => process.unit === unit.name).map(({ pid }) => pid),
  );
  const { mainPid, ...rest } = unit;
  const ended: Unit = {
    ...rest,
    active: result === undefined ? "inactive" : "failed",
    sub: result === undefined ? "dead" : "failed",
    since: now,
    result,
    ...(mainPid === undefined
      ? {}
      : { lastExit: { pid: mainPid, text: exit, duration: now - (unit.since ?? now) } }),
  };
  return replaceUnit(removeProcesses(system, pids), ended);
}

/** Puts `unit` in the place of the unit with its name. */
export function replaceUnit(system: HostSystem, unit: Unit): HostSystem {
  return {
    ...system,
    units: system.units.map((other) => (other.name === unit.name ? unit : other)),
  };
}

export function addEntries(system: HostSystem, entries: readonly JournalEntry[]): HostSystem {
  return { ...system, journal: [...system.journal, ...entries] };
}

/** The state of an active unit that has no process, by its type. */
function plainActiveState(unit: Unit): string {
  switch (unit.name.slice(unit.name.lastIndexOf(".") + 1)) {
    case "timer":
      return "waiting";
    case "socket":
      return "listening";
    case "mount":
      return "mounted";
    case "service":
      return "exited";
    default:
      return "active";
  }
}

/** The result of a start: the new system, and whether the unit runs now. */
export interface StartResult {
  readonly system: HostSystem;
  readonly ok: boolean;
}

/** Starts the unit `name` unless it is active, like `systemctl start`. */
export function startUnit(system: HostSystem, name: string, now: number): StartResult {
  const unit = findUnit(system, name);
  if (unit === undefined || unit.active === "active") {
    return { system, ok: unit !== undefined };
  }
  const title = `${unit.name} - ${unit.description}`;
  const log = (priority: number, message: string): JournalEntry => ({
    ...{ ...SYSTEMD, time: now, unit: name, priority, message },
  });
  const rest: Unit = { ...unit, result: undefined };
  if (unit.startError !== undefined) {
    const pid = nextPid(system, now);
    const identifier = unit.program?.name ?? "systemd";
    return {
      ok: false,
      system: addEntries(
        replaceUnit(system, {
          ...{ ...rest, active: "failed", sub: "failed", since: now, result: "exit-code" },
          lastExit: { pid, text: "code=exited, status=1/FAILURE", duration: 0 },
        }),
        [
          log(INFO, `Starting ${title}...`),
          { time: now, identifier, pid, priority: ERROR, message: unit.startError, unit: name },
          log(NOTICE, `${name}: Main process exited, code=exited, status=1/FAILURE`),
          log(WARNING, `${name}: Failed with result 'exit-code'.`),
          log(ERROR, `Failed to start ${title}.`),
        ],
      ),
    };
  }
  const { program } = unit;
  if (program === undefined) {
    // A oneshot service does its work at once and is done; other units just become active.
    const oneshot = unit.serviceType === "oneshot";
    const started: Unit = { ...rest, active: "active", sub: plainActiveState(unit), since: now };
    return {
      ok: true,
      system: addEntries(
        replaceUnit(
          system,
          oneshot ? { ...rest, active: "inactive", sub: "dead", since: now } : started,
        ),
        startEntries(started),
      ),
    };
  }
  const pid = nextPid(system, now);
  const process: Process = {
    ...{ pid, ppid: 1, uid: program.uid, group: pid, session: pid, state: "S", nice: 0 },
    ...{ threads: program.threads, startTime: now, cpuTime: 0 },
    ...{ virtual: program.virtual, resident: program.resident },
    ...{ name: program.name, command: program.command, unit: name },
    ...(program.tty === undefined ? {} : { tty: program.tty }),
    ...(program.handles === undefined ? {} : { handles: program.handles }),
  };
  const started: Unit = { ...rest, active: "active", sub: "running", since: now, mainPid: pid };
  return {
    ok: true,
    system: addEntries(
      replaceUnit({ ...system, processes: [...system.processes, process] }, started),
      startEntries(started),
    ),
  };
}

/** Whether stopping the unit `name` would end the player's session. */
export function unitCarriesSession(system: HostSystem, name: string): boolean {
  return system.processes.some(
    (process) => process.unit === name && carriesSession(system, process),
  );
}

/** Stops the unit `name` if it is active, like `systemctl stop`. */
export function stopUnit(system: HostSystem, name: string, now: number): HostSystem {
  const unit = findUnit(system, name);
  if (unit === undefined || unit.active === "inactive") {
    return system;
  }
  if (unit.active === "failed") {
    return system;
  }
  const title = `${unit.name} - ${unit.description}`;
  const log = (message: string): JournalEntry => ({
    ...{ ...SYSTEMD, time: now, unit: name, priority: INFO, message },
  });
  const exit =
    unit.serviceType === "notify" ? "code=exited, status=0/SUCCESS" : "code=killed, signal=TERM";
  const isService = unit.name.endsWith(".service");
  return addEntries(endService(system, unit, exit, now), [
    ...(isService ? [log(`Stopping ${title}...`)] : []),
    ...(isService ? [log(`${name}: Deactivated successfully.`)] : []),
    log(
      unit.name.endsWith(".target")
        ? `Stopped target ${title}.`
        : unit.name.endsWith(".socket")
          ? `Closed ${title}.`
          : `Stopped ${title}.`,
    ),
  ]);
}
