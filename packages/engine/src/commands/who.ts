// The coreutils commands `who`, `users` and `logname` 9.7: who is logged in on the host. The
// logins come from the host's running system, like those of `w`. The options of `who` for run
// levels, processes and the state of terminals are not simulated.

import { defineCommand } from "../command-registry";
import { findProcess, sessionSystem } from "../host-system";
import { formatDate } from "./date-format";
import { rejectOperands } from "./uname";

const FAILURE = 1;

const TIME_FORMAT = "%Y-%m-%d %H:%M";

export const who = defineCommand({
  name: "who",
  options: [
    { id: "all", short: "a", long: "all", argument: "none" },
    { id: "boot", short: "b", long: "boot", argument: "none" },
    { id: "count", short: "q", long: "count", argument: "none" },
    { id: "dead", short: "d", long: "dead", argument: "none" },
    { id: "heading", short: "H", long: "heading", argument: "none" },
    { id: "login", short: "l", long: "login", argument: "none" },
    { id: "lookup", long: "lookup", argument: "none" },
    { id: "message", short: "T", long: "message", argument: "none" },
    { id: "message", short: "w", argument: "none" },
    { id: "message", long: "mesg", argument: "none" },
    { id: "message", long: "writable", argument: "none" },
    { id: "own", short: "m", argument: "none" },
    { id: "process", short: "p", long: "process", argument: "none" },
    { id: "runlevel", short: "r", long: "runlevel", argument: "none" },
    { id: "short", short: "s", long: "short", argument: "none" },
    { id: "time", short: "t", long: "time", argument: "none" },
    { id: "users", short: "u", long: "users", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["boot", "count", "heading", "lookup", "own", "short"],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const { world, session, clock, stdin, options, operands, stdout } = invocation;
    const rejected = rejectOperands(invocation, 2);
    if (rejected !== undefined) {
      return rejected;
    }
    if (operands.length === 1) {
      // Another file with logins, such as `/var/log/wtmp`; the game has none.
      return { stop: { key: "command-not-simulated" } };
    }
    const wanted = new Set<string>(options.map((option) => option.id));
    const system = sessionSystem(world, session, clock.now());
    if (wanted.has("count")) {
      const names = system.logins.map((login) => login.user);
      stdout(`${names.join(" ")}\n# users=${String(names.length)}\n`);
      return { exitStatus: 0 };
    }
    const line = (user: string, terminal: string, time: string, comment: string): string =>
      `${user.padEnd(8)} ${terminal.padEnd(12)} ${time.padEnd(16)} ${comment}`.trimEnd() + "\n";
    if (wanted.has("heading")) {
      stdout(line("NAME", "LINE", "TIME", "COMMENT"));
    }
    if (wanted.has("boot")) {
      stdout(line("", "system boot", formatDate(TIME_FORMAT, system.bootTime), ""));
      return { exitStatus: 0 };
    }
    // `who am i`: only the login on the terminal of the standard input. A terminal window of the
    // desktop is none.
    const terminal =
      stdin.kind === "terminal" ? findProcess(system, system.shellPid)?.tty : undefined;
    const isOwn = wanted.has("own") || operands.length === 2;
    for (const { user, tty, from, time } of system.logins) {
      if (!isOwn || tty === terminal) {
        const comment = from === "" || from === "-" ? "" : `(${from})`;
        stdout(line(user, tty, formatDate(TIME_FORMAT, time), comment));
      }
    }
    return { exitStatus: 0 };
  },
});

export const users = defineCommand({
  name: "users",
  options: [
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const { world, session, clock, operands, stdout } = invocation;
    const rejected = rejectOperands(invocation, 1);
    if (rejected !== undefined) {
      return rejected;
    }
    if (operands.length === 1) {
      return { stop: { key: "command-not-simulated" } };
    }
    const names = sessionSystem(world, session, clock.now()).logins.map((login) => login.user);
    stdout(names.length === 0 ? "" : `${names.sort().join(" ")}\n`);
    return { exitStatus: 0 };
  },
});

export const logname = defineCommand({
  name: "logname",
  options: [
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const { world, session, clock, name, stdout, stderr } = invocation;
    const rejected = rejectOperands(invocation);
    if (rejected !== undefined) {
      return rejected;
    }
    const [login] = sessionSystem(world, session, clock.now()).logins;
    if (login === undefined) {
      stderr(`${name}: no login name\n`);
      return { exitStatus: FAILURE };
    }
    stdout(`${login.user}\n`);
    return { exitStatus: 0 };
  },
});
