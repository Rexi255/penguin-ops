// `pgrep` and `pkill` from procps 4.0.4, and `pidof` from sysvinit-utils 3.14: they find
// processes by name and other properties. `pgrep` prints their PIDs, `pkill` sends them a signal,
// and `pidof` looks up programs by their exact names.
//
// The pattern is an extended regular expression for the process name, which the kernel cuts off
// after 15 characters; `-f` searches the whole command line.

import type { CommandInvocation, RegisteredCommand } from "../command-registry";
import { hostOf } from "../fs-tree";
import { translatePattern } from "../grep-pattern";
import { isKernelThread, sendSignal } from "../host-system-changes";
import { type HostSystem, type Process, systemOf, withSystem } from "../host-system";
import type { CommandResult } from "../interpreter";
import type { OptionSpec } from "../options";
import { compileRegex, matchBudget } from "../regex";
import { signalName, signalNumber } from "../signals";
import { findGroup, findUser, findUserByUid, type Host } from "../world";
import { commandLine } from "./ps-columns";
import { defineUsageCommand, flag, withValue } from "./system-options";

const NO_MATCH = 1;
const USAGE_ERROR = 2;

/** The longest process name the kernel keeps (`TASK_COMM_LEN` without the NUL). */
const NAME_LENGTH = 15;

type GrepOption =
  | ("delimiter" | "list-name" | "list-full" | "lightweight" | "count" | "echo" | "signal")
  | ("inverse" | "full" | "pgroup" | "group" | "ignore-case" | "newest" | "oldest" | "older")
  | ("parent" | "session" | "terminal" | "euid" | "uid" | "exact" | "pidfile" | "logpidfile")
  | ("runstates" | "ignore-ancestors" | "cgroup" | "env" | "ns" | "nslist" | "queue" | "help")
  | "version";

/** The options of both programs, in the order of `pgrep.c`. */
const SHARED_OPTIONS: readonly OptionSpec<GrepOption>[] = [
  withValue("signal", undefined),
  flag("full", "f"),
  withValue("pgroup", "g"),
  withValue("group", "G"),
  flag("ignore-case", "i"),
  flag("newest", "n"),
  flag("oldest", "o"),
  withValue("older", "O"),
  withValue("parent", "P"),
  withValue("session", "s"),
  withValue("terminal", "t"),
  withValue("euid", "u"),
  withValue("uid", "U"),
  flag("exact", "x"),
  withValue("pidfile", "F"),
  flag("logpidfile", "L"),
  withValue("runstates", "r"),
  flag("ignore-ancestors", "A"),
  withValue("cgroup", undefined),
  withValue("ns", undefined),
  withValue("nslist", undefined),
  flag("count", "c"),
  flag("help", "h"),
  flag("version", "V"),
];

const SHARED_SIMULATED: readonly GrepOption[] = [
  ...(["full", "pgroup", "group", "ignore-case", "newest", "oldest", "older", "parent"] as const),
  ...(["session", "terminal", "euid", "uid", "exact", "runstates", "count"] as const),
  ...(["signal", "ignore-ancestors"] as const),
];

const usageText = (name: string, first: string): string => `
Usage:
 ${name} [options] <pattern>

Options:
${first} -c, --count               count of matching processes
 -f, --full                use full process name to match
 -g, --pgroup <PGID,...>   match listed process group IDs
 -G, --group <GID,...>     match real group IDs
 -i, --ignore-case         match case insensitively
 -n, --newest              select most recently started
 -o, --oldest              select least recently started
 -O, --older <seconds>     select where older than seconds
 -P, --parent <PPID,...>   match only child processes of the given parent
 -s, --session <SID,...>   match session IDs
     --signal <sig>        signal to send (either number or name)
 -t, --terminal <tty,...>  match by controlling terminal
 -u, --euid <ID,...>       match by effective IDs
 -U, --uid <ID,...>        match by real IDs
 -x, --exact               match exactly with the command name
 -F, --pidfile <file>      read PIDs from file
 -L, --logpidfile          fail if PID file is not locked
 -r, --runstates <state>   match runstates [D,S,Z,...]
 -A, --ignore-ancestors    exclude our ancestors from results
 --cgroup <grp,...>        match by cgroup v2 names
 --ns <PID>                match the processes that belong to the same
                           namespace as <pid>
 --nslist <ns,...>         list which namespaces will be considered for
                           the --ns option.
                           Available namespaces: ipc, mnt, net, pid, user, uts

 -h, --help     display this help and exit
 -V, --version  output version information and exit

For more details see pgrep(1).
`;

const PGREP_USAGE = ` -d, --delimiter <string>  specify output delimiter
 -l, --list-name           list PID and process name
 -a, --list-full           list PID and full command line
 -v, --inverse             negates the matching
 -w, --lightweight         list all TID
`;

const PKILL_USAGE = ` -<sig>, --signal <sig>    signal to send (either number or name)
 -H, --require-handler     match only if signal handler is present
 -q, --queue <value>       integer value to be sent with the signal
 -e, --echo                display what is killed
`;

/** A problem with the arguments, after which the program writes a message and exits. */
class Failure extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export const pgrep: RegisteredCommand = defineUsageCommand<GrepOption>({
  name: "pgrep",
  options: [
    withValue("delimiter", "d"),
    flag("list-name", "l"),
    flag("list-full", "a"),
    flag("inverse", "v"),
    flag("lightweight", "w"),
    ...SHARED_OPTIONS,
  ],
  simulated: ["delimiter", "list-name", "list-full", "inverse", ...SHARED_SIMULATED],
  usageErrorStatus: USAGE_ERROR,
  usage: (name) => usageText(name, PGREP_USAGE),
  run: (invocation) => reportFailure(invocation, () => runPgrep(invocation)),
});

function runPgrep(invocation: CommandInvocation<GrepOption>): CommandResult {
  const { stdout } = invocation;
  const { found } = findMatches(invocation);
  const has = (id: GrepOption) => invocation.options.some((option) => option.id === id);
  if (has("count")) {
    stdout(`${String(found.length)}\n`);
  } else if (found.length > 0) {
    const lines = found.map((process) => {
      const label = has("list-full")
        ? ` ${process.command === "" ? process.name : process.command}`
        : has("list-name")
          ? ` ${process.name}`
          : "";
      return `${String(process.pid)}${label}`;
    });
    stdout(`${lines.join(valueOf(invocation, "delimiter") ?? "\n")}\n`);
  }
  return { exitStatus: found.length === 0 ? NO_MATCH : 0 };
}

export const pkill: RegisteredCommand = defineUsageCommand<GrepOption>({
  name: "pkill",
  options: [flag("echo", "e"), withValue("queue", "q"), ...SHARED_OPTIONS],
  simulated: ["echo", ...SHARED_SIMULATED],
  usageErrorStatus: USAGE_ERROR,
  usage: (name) => usageText(name, PKILL_USAGE),
  // The first argument that names a signal, such as `-9` or `-KILL`, becomes `--signal`.
  prepare: ({ args }) => {
    const index = args.findIndex(
      (arg) => /^-[A-Z0-9]/iu.test(arg) && signalOf(arg.slice(1)) !== undefined,
    );
    return index < 0
      ? args
      : [`--signal=${(args[index] ?? "").slice(1)}`, ...args.toSpliced(index, 1)];
  },
  run: (invocation) => reportFailure(invocation, () => runPkill(invocation)),
});

function runPkill(invocation: CommandInvocation<GrepOption>): CommandResult {
  const { world, session, clock, name, stdout, stderr } = invocation;
  const signalText = valueOf(invocation, "signal") ?? "TERM";
  const signal = signalOf(signalText);
  if (signal === undefined) {
    stderr(`${name}: Unknown signal "${signalText}".\n`);
    return { exitStatus: USAGE_ERROR };
  }
  const { found, system: before } = findMatches(invocation);
  const has = (id: GrepOption) => invocation.options.some((option) => option.id === id);
  let system: HostSystem = before;
  let sent = 0;
  for (const process of found) {
    const outcome = sendSignal(
      ...([system, session.credentials.uid, process.pid] as const),
      ...([signalName(signal), clock.now()] as const),
    );
    switch (outcome.kind) {
      case "sent":
        system = outcome.system;
        sent++;
        if (has("echo")) {
          stdout(`${process.name} killed (pid ${String(process.pid)})\n`);
        }
        break;
      case "ends-session":
        return {
          stop: { key: "option-not-simulated", option: `-${signalName(signal) ?? ""}` },
          world: withSystem(world, session, system),
        };
      case "not-permitted":
        stderr(`${name}: killing pid ${String(process.pid)} failed: Operation not permitted\n`);
        break;
      case "no-such-process":
        break;
    }
  }
  if (has("count")) {
    stdout(`${String(found.length)}\n`);
  }
  const exitStatus = sent === 0 ? NO_MATCH : 0;
  return system === before
    ? { exitStatus }
    : { exitStatus, world: withSystem(world, session, system) };
}

/** The number of the signal `text`, a name or a number; 0 only checks. */
function signalOf(text: string): number | undefined {
  if (/^\d+$/u.test(text)) {
    const number = Number(text);
    return number === 0 || signalName(number) !== undefined ? number : undefined;
  }
  return signalNumber(text);
}

function reportFailure(
  invocation: CommandInvocation<GrepOption>,
  run: () => CommandResult,
): CommandResult {
  try {
    return run();
  } catch (error) {
    if (error instanceof Failure) {
      invocation.stderr(`${invocation.name}: ${error.message}\n`);
      return { exitStatus: error.status };
    }
    if (error instanceof PatternTooComplex) {
      return { stop: { key: "complex-pattern-not-simulated" } };
    }
    throw error;
  }
}

class PatternTooComplex extends Error {}

function valueOf(invocation: CommandInvocation<GrepOption>, id: GrepOption): string | undefined {
  return invocation.options.findLast((option) => option.id === id)?.argument;
}

/** The options that select processes without a pattern. */
const CRITERIA: ReadonlySet<GrepOption> = new Set<GrepOption>([
  ...(["pgroup", "group", "older", "parent", "session", "terminal", "euid", "uid"] as const),
  ...(["runstates", "newest", "oldest"] as const),
]);

type Test = (process: Process) => boolean;

function findMatches(invocation: CommandInvocation<GrepOption>): {
  readonly found: readonly Process[];
  readonly system: HostSystem;
} {
  const { name, options, operands, world, session, clock } = invocation;
  const host = hostOf(world, session);
  const now = clock.now();
  const system = systemOf(host, now);
  const has = (id: GrepOption) => options.some((option) => option.id === id);
  const tryHelp = `Try \`${name} --help' for more information.`;
  if (operands.length > 1) {
    throw new Failure(`only one pattern can be provided\n${tryHelp}`, USAGE_ERROR);
  }
  if (operands.length === 0 && !options.some((option) => CRITERIA.has(option.id))) {
    throw new Failure(`no matching criteria specified\n${tryHelp}`, USAGE_ERROR);
  }
  if (has("newest") && has("oldest")) {
    throw new Failure(`-n and -o are mutually exclusive\n${tryHelp}`, USAGE_ERROR);
  }
  const tests = options.flatMap(({ id, argument = "" }) => criterion(id, argument, host, now));
  const [pattern] = operands;
  if (pattern !== undefined) {
    tests.push(patternTest(pattern, has("full"), has("exact"), has("ignore-case")));
  }
  let found = system.processes.filter(
    (process) => tests.every((test) => test(process)) !== has("inverse"),
  );
  if (has("newest") || has("oldest")) {
    const direction = has("newest") ? 1 : -1;
    found = found
      .toSorted((a, b) => direction * (b.startTime - a.startTime || b.pid - a.pid))
      .slice(0, 1);
  }
  if (found.length === 0 && !has("full") && (pattern?.length ?? 0) > NAME_LENGTH) {
    throw new Failure(
      "pattern that searches for process name longer than 15 characters will result in zero matches\n" +
        `Try \`${name} -f' option to match against the complete command line.`,
      NO_MATCH,
    );
  }
  return { found, system };
}

/** The test of an option that selects processes; nothing for the other options. */
function criterion(id: GrepOption, argument: string, host: Host, now: number): readonly Test[] {
  const items = argument.split(",");
  switch (id) {
    case "euid":
    case "uid": {
      const uids = items.map((item) => numberOrName(item, "user", findUser(host, item)?.uid));
      return [(process) => uids.includes(process.uid)];
    }
    case "group": {
      const gids = items.map((item) => numberOrName(item, "group", findGroup(host, item)?.gid));
      return [(process) => gids.includes(findUserByUid(host, process.uid)?.gid ?? -1)];
    }
    case "parent": {
      const pids = items.map((item) => numberOrName(item, "process id"));
      return [(process) => pids.includes(process.ppid)];
    }
    case "pgroup": {
      const groups = items.map((item) => numberOrName(item, "process group"));
      return [(process) => groups.includes(process.group)];
    }
    case "session": {
      const sessions = items.map((item) => numberOrName(item, "session id"));
      return [(process) => sessions.includes(process.session)];
    }
    case "terminal":
      return [(process) => items.includes(process.tty ?? "-")];
    case "runstates":
      return [(process) => argument.includes(process.state)];
    case "older": {
      const age = Number(argument);
      if (!/^\d+$/u.test(argument)) {
        throw new Failure(`invalid argument: '${argument}'`, USAGE_ERROR);
      }
      return [(process) => now - process.startTime >= age * 1000];
    }
    case "delimiter":
    case "list-name":
    case "list-full":
    case "lightweight":
    case "count":
    case "echo":
    case "signal":
    case "inverse":
    case "full":
    case "ignore-case":
    case "newest":
    case "oldest":
    case "exact":
    case "pidfile":
    case "logpidfile":
    case "ignore-ancestors":
    case "cgroup":
    case "env":
    case "ns":
    case "nslist":
    case "queue":
    case "help":
    case "version":
      return [];
  }
}

function numberOrName(item: string, what: string, id?: number): number {
  if (id !== undefined) {
    return id;
  }
  if (!/^\d+$/u.test(item)) {
    throw new Failure(`invalid ${what} name: ${item}`.replace("id name", "id"), USAGE_ERROR);
  }
  return Number(item);
}

function patternTest(pattern: string, full: boolean, exact: boolean, ignoreCase: boolean): Test {
  const translated = translatePattern(exact ? `^(${pattern})$` : pattern, "extended");
  if (!translated.ok) {
    throw new Failure(`regex error: ${translated.error}`, USAGE_ERROR);
  }
  const matcher = compileRegex(translated.regex, ignoreCase);
  if (matcher === "too-complex") {
    throw new PatternTooComplex();
  }
  const budget = matchBudget();
  return (process) => {
    const text = full && process.command !== "" ? process.command : process.name;
    const result = matcher.search(Array.from(text), 0, budget, true);
    if (result === "too-complex") {
      throw new PatternTooComplex();
    }
    return result !== "none";
  };
}

type PidofOption = "single" | "check-root" | "quiet" | "scripts" | "omit" | "separator" | "threads";

export const pidof: RegisteredCommand = defineUsageCommand<PidofOption>({
  name: "pidof",
  options: [
    flag("check-root", "c", ""),
    withValue("separator", "d", ""),
    flag("quiet", "q", ""),
    flag("single", "s", ""),
    withValue("omit", "o", ""),
    flag("scripts", "x", ""),
    flag("threads", "z", ""),
  ],
  simulated: ["check-root", "separator", "quiet", "single", "omit", "scripts"],
  usageErrorStatus: NO_MATCH,
  usage: () => "pidof: invalid options on command line!\n\n",
  run: ({ options, operands, world, session, clock, stdout }) => {
    const { processes } = systemOf(hostOf(world, session), clock.now());
    const argument = (id: PidofOption) => options.findLast((option) => option.id === id)?.argument;
    const has = (id: PidofOption) => options.some((option) => option.id === id);
    const omitted = options.filter(({ id }) => id === "omit").map((option) => option.argument);
    const pids = operands.flatMap((program) => {
      const found = processes
        .filter((process) => runsProgram(process, program))
        .map((process) => String(process.pid))
        .filter((pid) => !omitted.includes(pid))
        .toReversed();
      return has("single") ? found.slice(0, 1) : found;
    });
    if (pids.length > 0 && !has("quiet")) {
      stdout(`${pids.join(argument("separator") ?? " ")}\n`);
    }
    return { exitStatus: pids.length === 0 ? NO_MATCH : 0 };
  },
});

/** Whether `process` runs `program`: a name without a directory, or the full path. */
function runsProgram(process: Process, program: string): boolean {
  if (isKernelThread(process)) {
    return false;
  }
  const [executable = ""] = commandLine(process).split(" ");
  if (program.includes("/")) {
    return executable === program;
  }
  const base = executable.slice(executable.lastIndexOf("/") + 1).replace(/^-|:$/gu, "");
  return base === program || process.name === program;
}
